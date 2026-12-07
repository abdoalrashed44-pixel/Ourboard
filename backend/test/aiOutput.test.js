// Unit tests for the checks in services/generateDiagram.js that clean up whatever the AI
// returns before it reaches the board. The AI itself is not called.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

let cleanDiagram;
let sanitizeShape;
let layoutDiagram;

before(async () => {
  // Creating the Gemini client without a key only prints a warning; quiet it
  const warn = console.warn;
  console.warn = () => {};
  ({ cleanDiagram, sanitizeShape } = await import('../services/generateDiagram.js'));
  ({ layoutDiagram } = await import('../services/layoutDiagram.js'));
  console.warn = warn;
});

// --- Generate: diagram content ---------------------------------------------------------

test('a diagram that is neither a flowchart nor a use case diagram is refused', () => {
  assert.throws(() => cleanDiagram(null), /flowchart or use case/);
  assert.throws(() => cleanDiagram({ kind: 'mindmap', nodes: [], edges: [] }), /flowchart or use case/);
});

test('a diagram with no usable steps is refused', () => {
  assert.throws(() => cleanDiagram({ kind: 'flowchart', nodes: [], edges: [] }), /usable steps/);
  assert.throws(
    () => cleanDiagram({ kind: 'flowchart', nodes: [{ id: 'a', type: 'actor', label: 'User' }], edges: [] }),
    /usable steps/
  );
});

test('a use case diagram with actors but no use cases is refused', () => {
  assert.throws(
    () => cleanDiagram({ kind: 'usecase', nodes: [{ id: 'a', type: 'actor', label: 'User' }], edges: [] }),
    /use cases/
  );
});

test('wrong node types, repeated ids and broken edges are dropped', () => {
  const clean = cleanDiagram({
    kind: 'flowchart',
    title: 'ignored',
    nodes: [
      { id: 's', type: 'start', label: '  Start  ' },
      { id: 's', type: 'end', label: 'Duplicate id' },
      { id: 'u', type: 'usecase', label: 'Not a flowchart type' },
      { id: '', type: 'process', label: 'No id' },
      { id: 'e', type: 'end', label: 'End' },
    ],
    edges: [
      { from: 's', to: 'e', style: 'flow' },
      { from: 's', to: 'missing', style: 'flow' },
      { from: 'e', to: 'e', style: 'flow' },
      { from: 's', to: 'e', style: 'something-else' },
    ],
  });
  assert.deepEqual(clean.nodes, [
    { id: 's', type: 'start', label: 'Start' },
    { id: 'e', type: 'end', label: 'End' },
  ]);
  assert.deepEqual(clean.edges, [
    { from: 's', to: 'e', label: '', style: 'flow' },
    { from: 's', to: 'e', label: '', style: 'flow' },
  ]);
});

test('diagrams are capped at 25 nodes, 40 edges and 80-character labels', () => {
  const nodes = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, type: 'process', label: 'x'.repeat(200) }));
  const edges = Array.from({ length: 60 }, (_, i) => ({ from: `n${i % 25}`, to: `n${(i + 1) % 25}`, style: 'flow' }));
  const clean = cleanDiagram({ kind: 'flowchart', nodes, edges });
  assert.equal(clean.nodes.length, 25);
  assert.equal(clean.edges.length, 40);
  assert.equal(clean.nodes[0].label.length, 80);
});

test('a cleaned AI answer lays out into board shapes end to end', () => {
  const aiAnswer = {
    kind: 'flowchart',
    title: '',
    nodes: [
      { id: '1', type: 'start', label: 'Start' },
      { id: '2', type: 'io', label: 'Enter email and password' },
      { id: '3', type: 'decision', label: 'Details correct?' },
      { id: '4', type: 'process', label: 'Open dashboard' },
      { id: '5', type: 'end', label: 'End' },
    ],
    edges: [
      { from: '1', to: '2', style: 'flow' },
      { from: '2', to: '3', style: 'flow' },
      { from: '3', to: '4', label: 'Yes', style: 'flow' },
      { from: '3', to: '2', label: 'No', style: 'flow' },
      { from: '4', to: '5', style: 'flow' },
    ],
  };
  const shapes = layoutDiagram(cleanDiagram(aiAnswer));
  assert.equal(shapes.length, 10);
  assert.ok(shapes.every((s) => s.createdBy === 'ai'));
});

// --- Convert sketch: individual shapes -------------------------------------------------

test('a shape type the board does not have is dropped', () => {
  assert.equal(sanitizeShape({ type: 'star', x: 0, y: 0, width: 10, height: 10 }), null);
  assert.equal(sanitizeShape(null), null);
});

test('a converted shape comes back in the board\'s shape format', () => {
  const shape = sanitizeShape({ type: 'rect', x: '12', y: 30, width: 100, height: 50, stroke: '#64D2FF', text: ' Server ' });
  assert.match(shape.id, /^shape_/);
  assert.deepEqual(
    { ...shape, id: undefined },
    {
      id: undefined, type: 'rect', x: 12, y: 30, width: 100, height: 50, stroke: '#64D2FF', strokeWidth: 2,
      fill: 'transparent', points: [], text: 'Server', fontSize: 18, createdBy: 'ai',
    }
  );
});

test('colours outside the app palette become white, and bad numbers become 0', () => {
  const shape = sanitizeShape({ type: 'circle', x: 'abc', y: null, width: NaN, height: 40, stroke: 'red' });
  assert.equal(shape.stroke, '#FFFFFF');
  assert.deepEqual([shape.x, shape.y, shape.width, shape.height], [0, 0, 0, 40]);
});

test('arrows need a start and an end point; stray odd numbers are trimmed', () => {
  assert.equal(sanitizeShape({ type: 'arrow', x: 0, y: 0, width: 0, height: 0, points: [1, 2] }), null);
  const arrow = sanitizeShape({ type: 'arrow', x: 0, y: 0, width: 0, height: 0, points: [1, 2, 'x', 3, 4, 5] });
  assert.deepEqual(arrow.points, [1, 2, 3, 4]);
  assert.equal(arrow.dashed, false);
  assert.equal(arrow.fontSize, 14);
});

test('a text shape is filled in its stroke colour so it shows on the dark board', () => {
  const text = sanitizeShape({ type: 'text', x: 0, y: 0, width: 50, height: 20, stroke: '#FFD60A', text: 'Note' });
  assert.equal(text.fill, '#FFD60A');
});
