// Unit tests for services/layoutDiagram.js: the code that turns the AI's diagram content
// (nodes and edges, no coordinates) into positioned board shapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutDiagram } from '../services/layoutDiagram.js';

const CONNECTOR_TYPES = ['arrow', 'line'];
const boxesOf = (shapes) => shapes.filter((s) => !CONNECTOR_TYPES.includes(s.type) && s.type !== 'boundary');
const connectorsOf = (shapes) => shapes.filter((s) => CONNECTOR_TYPES.includes(s.type));
const byText = (shapes, text) => shapes.find((s) => s.text === text && !CONNECTOR_TYPES.includes(s.type));

function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function assertNoOverlaps(shapes) {
  const boxes = boxesOf(shapes);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      assert.ok(!overlaps(boxes[i], boxes[j]), `"${boxes[i].text}" overlaps "${boxes[j].text}"`);
    }
  }
}

// Every shape must use the board's one shared shape format
function assertBoardShapeFormat(shapes) {
  const ids = new Set();
  for (const s of shapes) {
    assert.match(s.id, /^shape_[0-9a-f-]{36}$/);
    assert.ok(!ids.has(s.id), 'shape ids are unique');
    ids.add(s.id);
    for (const field of ['x', 'y', 'width', 'height', 'strokeWidth', 'fontSize']) {
      assert.equal(typeof s[field], 'number', `${field} is a number`);
      assert.ok(Number.isFinite(s[field]), `${field} is finite`);
    }
    assert.equal(typeof s.stroke, 'string');
    assert.equal(typeof s.text, 'string');
    assert.ok(Array.isArray(s.points));
    assert.equal(s.createdBy, 'ai');
  }
}

const flowchart = (nodes, edges) =>
  layoutDiagram({
    kind: 'flowchart',
    title: '',
    nodes: nodes.map(([id, type, label]) => ({ id, type, label })),
    edges: edges.map(([from, to, label = '']) => ({ from, to, label, style: 'flow' })),
  });

// --- Flowcharts ------------------------------------------------------------------------

test('a simple flowchart becomes one shape per step plus one arrow per edge', () => {
  const shapes = flowchart(
    [['s', 'start', 'Start'], ['p', 'process', 'Make tea'], ['e', 'end', 'End']],
    [['s', 'p'], ['p', 'e']]
  );
  assertBoardShapeFormat(shapes);
  assert.deepEqual(boxesOf(shapes).map((s) => s.type), ['pill', 'rect', 'pill']);
  assert.equal(connectorsOf(shapes).length, 2);
});

test('steps go top to bottom and arrows to the next row point straight down', () => {
  const shapes = flowchart(
    [['s', 'start', 'Start'], ['p', 'process', 'Make tea'], ['e', 'end', 'End']],
    [['s', 'p'], ['p', 'e']]
  );
  const [start, step, end] = ['Start', 'Make tea', 'End'].map((t) => byText(shapes, t));
  assert.ok(start.y + start.height < step.y && step.y + step.height < end.y);

  const arrow = connectorsOf(shapes).find((a) => a.from === start.id);
  assert.equal(arrow.to, step.id, 'the arrow records which two shapes it joins');
  assert.deepEqual(arrow.points, [
    start.x + start.width / 2, start.y + start.height, // bottom-middle of Start
    step.x + step.width / 2, step.y, // top-middle of the next step
  ]);
});

test('each step type gets its own shape and colour', () => {
  const shapes = flowchart(
    [
      ['s', 'start', 'Start'],
      ['i', 'io', 'Enter details'],
      ['d', 'decision', 'Valid?'],
      ['db', 'database', 'Users table'],
      ['e', 'end', 'End'],
    ],
    [['s', 'i'], ['i', 'd'], ['d', 'db', 'Yes'], ['d', 'e', 'No'], ['db', 'e']]
  );
  assert.equal(byText(shapes, 'Enter details').type, 'parallelogram');
  assert.equal(byText(shapes, 'Valid?').type, 'diamond');
  assert.equal(byText(shapes, 'Valid?').stroke, '#FFD60A');
  assert.equal(byText(shapes, 'Users table').type, 'cylinder');
  assert.equal(byText(shapes, 'Start').stroke, '#32D74B');
});

test('a decision\'s Yes and No branches sit side by side without overlapping', () => {
  const shapes = flowchart(
    [
      ['s', 'start', 'Start'],
      ['d', 'decision', 'Logged in?'],
      ['y', 'process', 'Open board'],
      ['n', 'process', 'Show sign-in'],
      ['e', 'end', 'End'],
    ],
    [['s', 'd'], ['d', 'y', 'Yes'], ['d', 'n', 'No'], ['y', 'e'], ['n', 'e']]
  );
  const yes = byText(shapes, 'Open board');
  const no = byText(shapes, 'Show sign-in');
  assert.equal(yes.y + yes.height / 2, no.y + no.height / 2, 'both branches are on the same row');
  assertNoOverlaps(shapes);
  const labels = connectorsOf(shapes).map((a) => a.text).filter(Boolean).sort();
  assert.deepEqual(labels, ['No', 'Yes'], 'branch labels are kept on the arrows');
});

test('a loop back to an earlier step is routed around the outside of the diagram', () => {
  const shapes = flowchart(
    [
      ['s', 'start', 'Start'],
      ['i', 'io', 'Enter password'],
      ['d', 'decision', 'Correct?'],
      ['e', 'end', 'End'],
    ],
    [['s', 'i'], ['i', 'd'], ['d', 'e', 'Yes'], ['d', 'i', 'No']]
  );
  const boxes = boxesOf(shapes);
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const left = Math.min(...boxes.map((b) => b.x));
  const loop = connectorsOf(shapes).find((a) => a.text === 'No');
  const xs = loop.points.filter((_, i) => i % 2 === 0);
  assert.ok(xs.some((x) => x > right || x < left), 'the loop goes out to a side lane');
  assert.ok(loop.points.length > 4, 'the loop has bends, not one straight line');
  assertNoOverlaps(shapes);
});

test('an arrow that skips a row goes around the steps in between, not through them', () => {
  const shapes = flowchart(
    [['a', 'start', 'Start'], ['b', 'process', 'Middle step'], ['c', 'end', 'End']],
    [['a', 'b'], ['b', 'c'], ['a', 'c']]
  );
  const middle = byText(shapes, 'Middle step');
  const skip = connectorsOf(shapes).find((a) => a.from === byText(shapes, 'Start').id && a.to === byText(shapes, 'End').id);
  const xs = skip.points.filter((_, i) => i % 2 === 0);
  assert.ok(xs.some((x) => x < middle.x || x > middle.x + middle.width));
  // No vertical part of the route passes through the middle step
  for (let i = 0; i + 3 < skip.points.length; i += 2) {
    const [x1, y1, x2, y2] = skip.points.slice(i, i + 4);
    if (x1 === x2 && x1 > middle.x && x1 < middle.x + middle.width) {
      assert.ok(Math.max(y1, y2) <= middle.y || Math.min(y1, y2) >= middle.y + middle.height);
    }
  }
});

test('long labels make a box wider up to a limit, then taller', () => {
  const short = byText(flowchart([['p', 'process', 'Go']], []), 'Go');
  const longLabel = 'Check every uploaded picture and shrink it in the browser before saving';
  const long = byText(flowchart([['p', 'process', longLabel]], []), longLabel);
  assert.equal(short.width, 170, 'short labels use the minimum width');
  assert.equal(long.width, 260, 'long labels stop at the maximum width');
  assert.ok(long.height > short.height, 'and wrap onto more lines');
});

test('steps that nothing leads to are still placed on the board', () => {
  const shapes = flowchart(
    [['s', 'start', 'Start'], ['e', 'end', 'End'], ['x', 'process', 'Orphan step']],
    [['s', 'e']]
  );
  assert.ok(byText(shapes, 'Orphan step'));
  assertNoOverlaps(shapes);
});

test('a larger flowchart has no overlapping steps', () => {
  const nodes = [['s', 'start', 'Start']];
  const edges = [];
  for (let i = 0; i < 8; i++) {
    nodes.push([`d${i}`, 'decision', `Check ${i}?`], [`p${i}`, 'process', `Handle case ${i}`]);
    edges.push([i === 0 ? 's' : `p${i - 1}`, `d${i}`], [`d${i}`, `p${i}`, 'Yes'], [`d${i}`, 's', 'No']);
  }
  nodes.push(['e', 'end', 'End']);
  edges.push(['p7', 'e']);
  const shapes = flowchart(nodes, edges);
  assertBoardShapeFormat(shapes);
  assertNoOverlaps(shapes);
  assert.equal(connectorsOf(shapes).length, edges.length);
});

// --- Use case diagrams -----------------------------------------------------------------

function library() {
  return layoutDiagram({
    kind: 'usecase',
    title: 'Library System',
    nodes: [
      { id: 'student', type: 'actor', label: 'Student' },
      { id: 'librarian', type: 'actor', label: 'Librarian' },
      { id: 'borrow', type: 'usecase', label: 'Borrow book' },
      { id: 'return', type: 'usecase', label: 'Return book' },
      { id: 'login', type: 'usecase', label: 'Log in' },
    ],
    edges: [
      { from: 'student', to: 'borrow', style: 'association' },
      { from: 'student', to: 'return', style: 'association' },
      { from: 'librarian', to: 'borrow', style: 'association' },
      { from: 'borrow', to: 'login', style: 'include' },
    ],
  });
}

test('a use case diagram has a titled system boundary drawn behind everything', () => {
  const shapes = library();
  assertBoardShapeFormat(shapes);
  assert.equal(shapes[0].type, 'boundary');
  assert.equal(shapes[0].text, 'Library System');
});

test('use cases sit inside the boundary and actors stand outside it, one on each side', () => {
  const shapes = library();
  const boundary = shapes[0];
  const inside = (s) =>
    s.x >= boundary.x && s.y >= boundary.y && s.x + s.width <= boundary.x + boundary.width && s.y + s.height <= boundary.y + boundary.height;

  for (const useCase of shapes.filter((s) => s.type === 'usecase')) assert.ok(inside(useCase), `${useCase.text} is inside`);
  const [student, librarian] = ['Student', 'Librarian'].map((t) => byText(shapes, t));
  assert.ok(student.x + student.width < boundary.x, 'first actor stands on the left');
  assert.ok(librarian.x > boundary.x + boundary.width, 'second actor stands on the right');
  assertNoOverlaps(shapes);
});

test('actor links are plain lines and «include» links are dashed labelled arrows', () => {
  const shapes = library();
  const lines = shapes.filter((s) => s.type === 'line');
  const include = shapes.find((s) => s.type === 'arrow');
  assert.equal(lines.length, 3, 'one line per actor link');
  assert.equal(include.text, '«include»');
  assert.equal(include.dashed, true);
  assert.equal(include.from, byText(shapes, 'Borrow book').id);
  assert.equal(include.to, byText(shapes, 'Log in').id);
});

test('a use case that is included sits right next to the one that includes it', () => {
  const shapes = library();
  const ovals = shapes.filter((s) => s.type === 'usecase').sort((a, b) => a.y - b.y);
  const order = ovals.map((s) => s.text);
  assert.equal(Math.abs(order.indexOf('Borrow book') - order.indexOf('Log in')), 1);
});

test('more than six use cases are split into two columns, and a missing title becomes "System"', () => {
  const nodes = [{ id: 'a', type: 'actor', label: 'User' }];
  for (let i = 0; i < 8; i++) nodes.push({ id: `u${i}`, type: 'usecase', label: `Do thing ${i}` });
  const shapes = layoutDiagram({ kind: 'usecase', title: '', nodes, edges: [] });
  const columns = new Set(shapes.filter((s) => s.type === 'usecase').map((s) => Math.round(s.x)));
  assert.equal(columns.size, 2);
  assert.equal(shapes[0].text, 'System');
  assertNoOverlaps(shapes);
});
