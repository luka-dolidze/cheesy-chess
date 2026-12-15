'use strict';

/* ============================================================
   Chess engine (pure logic, no DOM) + UI (DOM, guarded below)
   Board: board[row][col], row 0 = rank 8 (Black home), row 7 = rank 1
          col 0 = file a ... col 7 = file h
   Piece: { type: 'p'|'n'|'b'|'r'|'q'|'k' (plus fairy 'j' jester, 'c' cheese, 'm' miner, 't' cat, 's' soldier), color: 'w'|'b' } | null
   ============================================================ */

const GLYPHS = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙', j: '🃏', c: '🧀', m: '⛏️', t: '🐱', s: '🪖', u: '🦄', d: '🐉' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟', j: '🃏', c: '🧀', m: '⛏️', t: '🐱', s: '🪖', u: '🦄', d: '🐉' }
};
const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000, j: 300, c: 400, m: 450, t: 320, s: 200 };
const FILES = 'abcdefghijklmnopqrstuvwxyz';
const MATE_SCORE = 100000;

const PST = {
  p: [
    [0, 0, 0, 0, 0, 0, 0, 0], [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10], [5, 5, 10, 25, 25, 10, 5, 5],
    [0, 0, 0, 20, 20, 0, 0, 0], [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5], [0, 0, 0, 0, 0, 0, 0, 0]
  ],
  n: [
    [-50, -40, -30, -30, -30, -30, -40, -50], [-40, -20, 0, 0, 0, 0, -20, -40],
    [-30, 0, 10, 15, 15, 10, 0, -30], [-30, 5, 15, 20, 20, 15, 5, -30],
    [-30, 0, 15, 20, 20, 15, 0, -30], [-30, 5, 10, 15, 15, 10, 5, -30],
    [-40, -20, 0, 5, 5, 0, -20, -40], [-50, -40, -30, -30, -30, -30, -40, -50]
  ],
  b: [
    [-20, -10, -10, -10, -10, -10, -10, -20], [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 10, 10, 5, 0, -10], [-10, 5, 5, 10, 10, 5, 5, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10], [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 5, 0, 0, 0, 0, 5, -10], [-20, -10, -10, -10, -10, -10, -10, -20]
  ],
  r: [
    [0, 0, 0, 0, 0, 0, 0, 0], [5, 10, 10, 10, 10, 10, 10, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5], [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5], [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5], [0, 0, 0, 5, 5, 0, 0, 0]
  ],
  q: [
    [-20, -10, -10, -5, -5, -10, -10, -20], [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10], [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5], [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10], [-20, -10, -10, -5, -5, -10, -10, -20]
  ],
  k: [
    [-30, -40, -40, -50, -50, -40, -40, -30], [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30], [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20], [-10, -20, -20, -20, -20, -20, -20, -10],
    [20, 20, 0, 0, 0, 0, 20, 20], [20, 30, 10, 0, 0, 10, 30, 20]
  ],
  j: Array.from({ length: 8 }, () => Array(8).fill(0)),
  c: Array.from({ length: 8 }, () => Array(8).fill(0)),
  m: Array.from({ length: 8 }, () => Array(8).fill(0)),
  t: Array.from({ length: 8 }, () => Array(8).fill(0)),
  s: Array.from({ length: 8 }, () => Array(8).fill(0))
};
// Fairy-piece tables: the engine used to score them at 0 everywhere beyond
// material, so the Cheese Guide was blind to their placement. Seed each
// table from its closest standard analogue (miner~rook, cat~bishop,
// jester~knight as a generic agile piece) with small generated tables for
// soldier (advance + centralise) and cheese (uncapturable, so the centre
// is a fine place to sit — unlike a king).
PST.j = PST.n.map(row => row.slice());
PST.m = PST.r.map(row => row.slice());
PST.t = PST.b.map(row => row.slice());
{
  const soldierCenter = [0, 4, 8, 12, 12, 8, 4, 0];
  PST.s = Array.from({ length: 8 }, (_, mirror) =>
    Array.from({ length: 8 }, (_, c) => (7 - mirror) * 4 + soldierCenter[c]));
  PST.c = Array.from({ length: 8 }, (_, mirror) =>
    Array.from({ length: 8 }, (_, c) => {
      const d = Math.max(Math.abs(mirror - 3.5), Math.abs(c - 3.5));
      return Math.round((3.5 - d) * 6);
    }));
}

// King table for the endgame: come to the centre and approach the enemy king
// (the middlegame table above prefers the corner, which is right early on
// and exactly wrong once the queens come off).
const KING_PST_ENDGAME = [
  [-50, -40, -30, -20, -20, -30, -40, -50], [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30], [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30], [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30], [-50, -30, -30, -30, -30, -30, -30, -50]
];
// Bonus for a passed pawn by how far it has advanced (0 = on its home rank).
const PASSED_PAWN_BONUS = [0, 10, 20, 35, 60, 100];
// Centipawns per reachable square in evaluate()'s mobility term, and the
// movement value a jester has while it is tracing a given pattern (its base
// value in VALUES assumes an average pattern; a queen pattern is far more
// dangerous than a pawn pattern for the one move the pattern lasts).
const MOBILITY_WEIGHT = { p: 2, n: 5, b: 5, r: 3, q: 2, k: 2, j: 3, c: 3, m: 4, t: 4, s: 3 };
const JESTER_PATTERN_VALUES = { p: 120, n: 320, b: 330, r: 500, q: 850, k: 320, c: 350, m: 450, t: 320, s: 200 };

function createInitialState() {
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let c = 0; c < 8; c++) {
    board[0][c] = { type: back[c], color: 'b' };
    board[1][c] = { type: 'p', color: 'b' };
    board[6][c] = { type: 'p', color: 'w' };
    board[7][c] = { type: back[c], color: 'w' };
  }
  return {
    board,
    // Parallel to board: true where the Mod Block Tool removed the square
    // (a hole there — no piece can land on it and sliders cannot pass it).
    blocked: Array.from({ length: 8 }, () => Array(8).fill(false)),
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null, // { r, c } square behind a pawn that just double-moved
    halfmove: 0,
    fullmove: 1,
    // Most recent move by each color — the Jester traces the opponent's entry
    // and moves like that piece. effectiveType resolves jesters to the pattern
    // they mimicked, so tracing chains through jester moves to a real piece.
    lastMoveByColor: { w: null, b: null },
    // Jesters on the board, by color, kept in sync by cloneState/applyMove
    // (and refreshed after Mod edits) so isSquareAttacked does not rescan
    // all 64 squares for every attack test. Absent on hand-built states,
    // where the scan fallback is used instead.
    _jesters: { w: [], b: [] },
    // Same idea for kings: legality tests look the king up for every
    // pseudo-legal move, so a maintained position beats a board scan.
    _kings: computeKings(board)
  };
}

function computeKings(board) {
  const kings = { w: null, b: null };
  for (let r = 0; r < board.length; r++) for (let c = 0; c < board[r].length; c++) {
    const p = board[r][c];
    if (p && p.type === 'k') kings[p.color] = { r, c };
  }
  return kings;
}
function refreshKings(state) {
  if (state && state._kings) state._kings = computeKings(state.board);
}
function refreshPieceTrackers(state) {
  refreshJesters(state);
  refreshKings(state);
}
// Maintained king position when the state carries one, else a board scan.
function kingPosition(state, color) {
  if (state && state._kings && state.board) return state._kings[color] || null;
  return state && state.board ? findKing(state.board, color) : null;
}

function computeJesters(board) {
  const jesters = { w: [], b: [] };
  for (let r = 0; r < board.length; r++) for (let c = 0; c < board[r].length; c++) {
    const p = board[r][c];
    if (p && p.type === 'j') jesters[p.color].push({ r, c });
  }
  return jesters;
}
function refreshJesters(state) {
  if (state && state._jesters) state._jesters = computeJesters(state.board);
}

function cloneState(state) {
  const jesters = { w: [], b: [] };
  const kings = { w: null, b: null };
  const board = state.board.map((row, r) => row.map((p, c) => {
    if (!p) return null;
    if (p.type === 'j') jesters[p.color].push({ r, c });
    if (p.type === 'k') kings[p.color] = { r, c };
    return { type: p.type, color: p.color };
  }));
  return {
    board,
    _jesters: jesters,
    _kings: kings,
    blocked: state.blocked
      ? state.blocked.map(row => row.slice())
      : state.board.map(row => row.map(() => false)),
    turn: state.turn,
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    halfmove: state.halfmove,
    fullmove: state.fullmove,
    lastMoveByColor: {
      w: state.lastMoveByColor && state.lastMoveByColor.w
        ? { ...state.lastMoveByColor.w, from: { ...state.lastMoveByColor.w.from }, to: { ...state.lastMoveByColor.w.to } } : null,
      b: state.lastMoveByColor && state.lastMoveByColor.b
        ? { ...state.lastMoveByColor.b, from: { ...state.lastMoveByColor.b.from }, to: { ...state.lastMoveByColor.b.to } } : null
    }
  };
}

function cloneMove(m) {
  return {
    from: { ...m.from }, to: { ...m.to },
    piece: m.piece ? { ...m.piece } : null,
    capturedPiece: m.capturedPiece ? { ...m.capturedPiece } : null,
    explodedPiece: m.explodedPiece ? { ...m.explodedPiece } : null, // capturer destroyed by a captured miner
    promotion: m.promotion || null,
    mimicType: m.mimicType || null, // jester only: pattern it is tracing
    isCastle: m.isCastle || null,
    isEnPassant: !!m.isEnPassant,
    isDouble: !!m.isDouble
  };
}

function inBounds(r, c, board) {
  const rows = board ? board.length : 8;
  const cols = board && board[0] ? board[0].length : 8;
  return r >= 0 && r < rows && c >= 0 && c < cols;
}
function opponent(color) { return color === 'w' ? 'b' : 'w'; }
function squareName(r, c, rows) { return FILES[c] + ((rows || 8) - r); }
function isBlockedIn(blocked, r, c) { return !!(blocked && blocked[r] && blocked[r][c]); }
function anyBlocked(blocked) {
  if (!blocked) return false;
  for (let r = 0; r < blocked.length; r++) for (let c = 0; c < blocked[r].length; c++) {
    if (blocked[r][c]) return true;
  }
  return false;
}

// Mod Block Tool: grow the board by one row/column towards the fringe cell
// (r, c) just outside the current rectangle (corners grow both ways). The
// clicked cell becomes a new playable square; every other new cell starts
// removed (blocked), so irregular shapes can be built cell by cell.
function expandBoardAt(state, r, c) {
  const rows = state.board.length, cols = state.board[0].length;
  const addTop = r < 0, addBottom = r >= rows, addLeft = c < 0, addRight = c >= cols;
  if (!addTop && !addBottom && !addLeft && !addRight) return false;
  const rowOff = addTop ? 1 : 0, colOff = addLeft ? 1 : 0;
  const newRows = rows + (addTop || addBottom ? 1 : 0);
  const newCols = cols + (addLeft || addRight ? 1 : 0);
  const newBoard = Array.from({ length: newRows }, () => Array(newCols).fill(null));
  const newBlocked = Array.from({ length: newRows }, () => Array(newCols).fill(true));
  for (let or_ = 0; or_ < rows; or_++) for (let oc = 0; oc < cols; oc++) {
    newBoard[or_ + rowOff][oc + colOff] = state.board[or_][oc];
    newBlocked[or_ + rowOff][oc + colOff] = isBlockedIn(state.blocked, or_, oc);
  }
  const nr = addTop ? 0 : addBottom ? newRows - 1 : r + rowOff;
  const nc = addLeft ? 0 : addRight ? newCols - 1 : c + colOff;
  newBlocked[nr][nc] = false;
  newBoard[nr][nc] = null;
  state.board = newBoard;
  state.blocked = newBlocked;
  refreshPieceTrackers(state); // piece rows/cols may have shifted with the board
  // Keep stored coordinates pointing at the same squares after the shift.
  const shift = p => { if (p) { p.r += rowOff; p.c += colOff; } };
  if (state.enPassant) shift(state.enPassant);
  if (state.lastMoveByColor) for (const col of ['w', 'b']) {
    const e = state.lastMoveByColor[col];
    if (e) { shift(e.from); shift(e.to); }
  }
  return true;
}

function findKing(board, color) {
  const rows = board.length, cols = board[0] ? board[0].length : 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = board[r][c];
    if (p && p.type === 'k' && p.color === color) return { r, c };
  }
  return null;
}

// positionsState (optional) supplies the jester positions for `board` when
// it is a different state object than the pattern state — see
// isInCheckAfterMove, where attacks are judged on the new board but with
// the pattern from before the move.
function isSquareAttacked(board, r, c, byColor, state, positionsState) {
  // Pawns: a white pawn attacks from one row below (r+1), black from r-1.
  const pawnRow = byColor === 'w' ? r + 1 : r - 1;
  for (const dc of [-1, 1]) {
    if (inBounds(pawnRow, c + dc, board)) {
      const p = board[pawnRow][c + dc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }
  // Knights
  for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    if (inBounds(r + dr, c + dc, board)) {
      const p = board[r + dr][c + dc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }
  // King — and Cheese, which moves (and thus attacks) like a king
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    if (inBounds(r + dr, c + dc, board)) {
      const p = board[r + dr][c + dc];
      if (p && p.color === byColor && (p.type === 'k' || p.type === 'c')) return true;
    }
  }
  // Miner: rook-like attacks, but only up to 3 squares away (and blocked by
  // any intervening piece, like a rook's).
  for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    for (let step = 1; step <= 3; step++) {
      const nr = r + dr * step, nc = c + dc * step;
      if (!inBounds(nr, nc, board)) break;
      if (isBlockedIn(state && state.blocked, nr, nc)) break; // removed square stops the ray
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && p.type === 'm') return true;
        break;
      }
    }
  }
  // Cat: diagonal attacks up to 3 squares. Friendly pieces (the cat's own
  // color) do not block it — it slips past them — but enemy pieces do.
  for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
    for (let step = 1; step <= 3; step++) {
      const nr = r + dr * step, nc = c + dc * step;
      if (!inBounds(nr, nc, board)) break;
      if (isBlockedIn(state && state.blocked, nr, nc)) break; // removed square stops the ray
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && p.type === 't') return true;
        if (p.color !== byColor) break; // enemy piece blocks the diagonal
        // friendly piece: the cat passes through it, keep looking
      }
    }
  }
  // Soldier: attacks the four orthogonal neighbours, plus the two squares
  // diagonally in front of it (like a pawn's captures: up-left/up-right for
  // White, down-left/down-right for Black). Backward diagonals are safe.
  for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    if (inBounds(r + dr, c + dc, board)) {
      const p = board[r + dr][c + dc];
      if (p && p.color === byColor && p.type === 's') return true;
    }
  }
  {
    const soldierRow = byColor === 'w' ? r + 1 : r - 1; // a soldier attacks up to r-1 (White)
    for (const dc of [-1, 1]) {
      if (inBounds(soldierRow, c + dc, board)) {
        const p = board[soldierRow][c + dc];
        if (p && p.color === byColor && p.type === 's') return true;
      }
    }
  }
  // Jester: attacks according to the pattern it is currently tracing — the
  // opponent's last move (state.lastMoveByColor). This is what lets a jester
  // give check and even checkmate, instead of only being a piece that moves.
  if (state && state.lastMoveByColor) {
    const oppLast = state.lastMoveByColor[opponent(byColor)];
    const pat = oppLast && oppLast.effectiveType;
    if (pat && pat !== 'j') {
      // Prefer the maintained jester list for this board; fall back to a
      // scan for hand-built states that carry no list.
      let jesterPositions = null;
      const ps = positionsState || state;
      if (ps && ps.board === board && ps._jesters && Array.isArray(ps._jesters[byColor])) {
        jesterPositions = ps._jesters[byColor];
      } else {
        jesterPositions = [];
        for (let jr = 0; jr < board.length; jr++) for (let jc = 0; jc < board[jr].length; jc++) {
          const jp = board[jr][jc];
          if (jp && jp.type === 'j' && jp.color === byColor) jesterPositions.push({ r: jr, c: jc });
        }
      }
      for (const jpPos of jesterPositions) {
        const jr = jpPos.r, jc = jpPos.c;
        const jp = board[jr][jc];
        if (!jp || jp.type !== 'j' || jp.color !== byColor) continue;
        const dr = r - jr, dc = c - jc;
        if (pat === 'p') {
          if (dr === (byColor === 'w' ? -1 : 1) && Math.abs(dc) === 1) return true;
        } else if (pat === 'n') {
          if ((Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2)) return true;
        } else if (pat === 'k' || pat === 'c') {
          // Tracing a cheese: one square in any direction, like a king.
          if (Math.max(Math.abs(dr), Math.abs(dc)) === 1) return true;
        } else if (pat === 's') {
          // Soldier pattern: orthogonal neighbours, plus forward diagonals only.
          if (Math.abs(dr) + Math.abs(dc) === 1) return true;
          if (dr === (byColor === 'w' ? -1 : 1) && Math.abs(dc) === 1) return true;
        } else { // b / r / q / m / t sliders, path must be clear (miner/cat: max 3 squares; cat slips past friendly pieces)
          const diag = dr !== 0 && Math.abs(dr) === Math.abs(dc);
          const straight = dr === 0 || dc === 0;
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          const aligned = pat === 'b' ? diag : pat === 'r' ? straight
            : pat === 'm' ? (straight && dist <= 3)
            : pat === 't' ? (diag && dist <= 3)
            : (diag || straight);
          if (!aligned) continue;
          let clear = true;
          const sr = Math.sign(dr), sc = Math.sign(dc);
          let pr = jr + sr, pc = jc + sc;
          while (pr !== r || pc !== c) {
            const blocker = board[pr][pc];
            // Tracing a cat, friendly pieces on the diagonal do not block.
            // A removed (blocked) square blocks every pattern, cat included.
            if (isBlockedIn(state && state.blocked, pr, pc) ||
                (blocker && (pat !== 't' || blocker.color !== byColor))) { clear = false; break; }
            pr += sr; pc += sc;
          }
          if (clear) return true;
        }
      }
    }
  }
  // Sliding: bishops/queens diagonally, rooks/queens straight
  const rays = [
    [[-1,-1],[-1,1],[1,-1],[1,1]], [[-1,0],[1,0],[0,-1],[0,1]]
  ];
  for (let i = 0; i < 2; i++) {
    for (const [dr, dc] of rays[i]) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc, board)) {
        if (isBlockedIn(state && state.blocked, nr, nc)) break; // removed square stops the ray
        const p = board[nr][nc];
        if (p) {
          if (p.color === byColor) {
            if (i === 0 && (p.type === 'b' || p.type === 'q')) return true;
            if (i === 1 && (p.type === 'r' || p.type === 'q')) return true;
          }
          break;
        }
        nr += dr; nc += dc;
      }
    }
  }
  return false;
}

function isInCheck(state, color) {
  const k = kingPosition(state, color);
  return k ? isSquareAttacked(state.board, k.r, k.c, opponent(color), state) : false;
}

// King safety right after `color` moves: jester attacks are evaluated with
// the pattern the jester had BEFORE this move (from prevState), because that
// is how the jester attacks during this turn. (In the resulting state its
// pattern has already changed to trace the move just made — using that would
// let a king walk out of a knight-pattern check by simply moving.)
function isInCheckAfterMove(next, color, prevState) {
  const k = kingPosition(next, color);
  // Pattern from prevState, jester positions from next (its board).
  return k ? isSquareAttacked(next.board, k.r, k.c, opponent(color), prevState, next) : false;
}

function generatePseudoMoves(state, color) {
  const moves = [];
  const board = state.board;
  const rows = board.length, cols = board[0] ? board[0].length : 0;
  const add = (r1, c1, r2, c2, extra) => {
    if (isBlockedIn(state.blocked, r2, c2)) return; // removed squares are never landing squares
    moves.push(Object.assign({
      from: { r: r1, c: c1 }, to: { r: r2, c: c2 },
      piece: { ...board[r1][c1] }, promotion: null,
      isCastle: null, isEnPassant: false, isDouble: false
    }, extra || {}));
  };

  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const piece = board[r][c];
    if (!piece || piece.color !== color) continue;

    if (piece.type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? rows - 2 : 1;
      const promoRow = color === 'w' ? 0 : rows - 1;
      const oneR = r + dir;
      const pawnMove = (r2, c2, extra) => {
        if (r2 === promoRow) {
          for (const promo of ['q', 'r', 'b', 'n']) add(r, c, r2, c2, Object.assign({ promotion: promo }, extra));
        } else add(r, c, r2, c2, extra);
      };
      if (inBounds(oneR, c, board) && !board[oneR][c] && !isBlockedIn(state.blocked, oneR, c)) {
        pawnMove(oneR, c);
        const twoR = r + 2 * dir;
        if (r === startRow && !board[twoR][c]) add(r, c, twoR, c, { isDouble: true });
      }
      for (const dc of [-1, 1]) {
        const nr = r + dir, nc = c + dc;
        if (!inBounds(nr, nc, board)) continue;
        const target = board[nr][nc];
        if (target && target.color !== color) pawnMove(nr, nc);
        else if (state.enPassant && state.enPassant.r === nr && state.enPassant.c === nc) {
          add(r, c, nr, nc, { isEnPassant: true });
        }
      }
    } else if (piece.type === 'n' || piece.type === 'k') {
      const offsets = piece.type === 'n'
        ? [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]
        : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for (const [dr, dc] of offsets) {
        const nr = r + dr, nc = c + dc;
        if (!inBounds(nr, nc, board)) continue;
        const t = board[nr][nc];
        if (!t || t.color !== color) add(r, c, nr, nc);
      }
      if (piece.type === 'k') {
        const homeRow = color === 'w' ? 7 : 0;
        // Castling is defined only on the standard 8x8 board.
        if (rows === 8 && cols === 8 && r === homeRow && c === 4) {
          const rightsK = color === 'w' ? state.castling.wK : state.castling.bK;
          const rightsQ = color === 'w' ? state.castling.wQ : state.castling.bQ;
          const rookK = board[homeRow][7], rookQ = board[homeRow][0];
          if (rightsK && rookK && rookK.type === 'r' && rookK.color === color &&
              !board[homeRow][5] && !board[homeRow][6]) {
            add(r, c, homeRow, 6, { isCastle: 'K' });
          }
          if (rightsQ && rookQ && rookQ.type === 'r' && rookQ.color === color &&
              !board[homeRow][3] && !board[homeRow][2] && !board[homeRow][1]) {
            add(r, c, homeRow, 2, { isCastle: 'Q' });
          }
        }
      }
    } else if (piece.type === 'c') {
      // Cheese: moves one square like a king (but never castles, and never
      // captures the enemy king or an enemy cheese — cheese is uncapturable,
      // see generateLegalMoves).
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (!inBounds(nr, nc, board)) continue;
        const t = board[nr][nc];
        if (!t || (t.color !== color && t.type !== 'k' && t.type !== 'c')) add(r, c, nr, nc);
      }
    } else if (piece.type === 'm') {
      // Miner: moves like a rook but at most 3 squares. Capturing anything
      // (except that the king may never capture it — see generateLegalMoves)
      // is allowed; if it is itself captured it explodes and destroys the
      // capturer (see applyMove).
      for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        for (let step = 1; step <= 3; step++) {
          const nr = r + dr * step, nc = c + dc * step;
          if (!inBounds(nr, nc, board)) break;
          if (isBlockedIn(state.blocked, nr, nc)) break;
          const t = board[nr][nc];
          if (!t) add(r, c, nr, nc);
          else { if (t.color !== color) add(r, c, nr, nc); break; }
        }
      }
    } else if (piece.type === 't') {
      // Cat: moves diagonally up to 3 squares. It slips through friendly
      // pieces (but cannot land on them) and is blocked by enemy pieces
      // (it may capture the first enemy piece on a diagonal, no further).
      for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        for (let step = 1; step <= 3; step++) {
          const nr = r + dr * step, nc = c + dc * step;
          if (!inBounds(nr, nc, board)) break;
          if (isBlockedIn(state.blocked, nr, nc)) break;
          const t = board[nr][nc];
          if (!t) add(r, c, nr, nc);
          else if (t.color !== color) { add(r, c, nr, nc); break; }
          // friendly piece: no landing here, but the cat passes through it
        }
      }
    } else if (piece.type === 's') {
      // Soldier: one square up/down/left/right (move or capture), and it may
      // also capture diagonally forward (up-left/up-right for White,
      // down-left/down-right for Black). Diagonal steps are captures only —
      // never onto an empty square, and never backward.
      const dir = color === 'w' ? -1 : 1;
      for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const nr = r + dr, nc = c + dc;
        if (!inBounds(nr, nc, board)) continue;
        const t = board[nr][nc];
        if (!t || t.color !== color) add(r, c, nr, nc);
      }
      for (const dc of [-1, 1]) {
        const nr = r + dir, nc = c + dc;
        if (!inBounds(nr, nc, board)) continue;
        const t = board[nr][nc];
        if (t && t.color !== color) add(r, c, nr, nc); // forward-diagonal capture only
      }
    } else if (piece.type === 'j') {
      // Jester: no movement of its own — it traces the opponent's last move
      // and moves exactly like that piece did (effectiveType). Until the
      // opponent has moved at all, it cannot move.
      const oppLast = state.lastMoveByColor && state.lastMoveByColor[opponent(color)];
      const target = oppLast ? oppLast.effectiveType : null;
      if (target === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRow = color === 'w' ? rows - 2 : 1;
        const promoRow = color === 'w' ? 0 : rows - 1;
        const oneR = r + dir;
        const pawnMove = (r2, c2, extra) => {
          if (r2 === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) {
              add(r, c, r2, c2, Object.assign({ promotion: promo, mimicType: 'p' }, extra));
            }
          } else add(r, c, r2, c2, Object.assign({ mimicType: 'p' }, extra));
        };
        if (inBounds(oneR, c, board) && !board[oneR][c] && !isBlockedIn(state.blocked, oneR, c)) {
          pawnMove(oneR, c);
          const twoR = r + 2 * dir;
          if (r === startRow && !board[twoR][c]) add(r, c, twoR, c, { isDouble: true, mimicType: 'p' });
        }
        for (const dc of [-1, 1]) {
          const nr = r + dir, nc = c + dc;
          if (!inBounds(nr, nc, board)) continue;
          const t = board[nr][nc];
          if (t && t.color !== color) pawnMove(nr, nc);
          else if (state.enPassant && state.enPassant.r === nr && state.enPassant.c === nc) {
            add(r, c, nr, nc, { isEnPassant: true, mimicType: 'p' });
          }
        }
      } else if (target === 'n' || target === 'k' || target === 'c') {
        // King/cheese pattern is a single step only — a jester never castles.
        // (Tracing a cheese used to fall through every branch and immobilise
        // the jester entirely.)
        const offsets = target === 'n'
          ? [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]
          : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
        for (const [dr, dc] of offsets) {
          const nr = r + dr, nc = c + dc;
          if (!inBounds(nr, nc, board)) continue;
          const t = board[nr][nc];
          if (!t || t.color !== color) add(r, c, nr, nc, { mimicType: target });
        }
      } else if (target === 'm') {
        // Tracing a miner: rook-like steps of at most 3 squares.
        for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
          for (let step = 1; step <= 3; step++) {
            const nr = r + dr * step, nc = c + dc * step;
            if (!inBounds(nr, nc, board)) break;
            if (isBlockedIn(state.blocked, nr, nc)) break;
            const t = board[nr][nc];
            if (!t) add(r, c, nr, nc, { mimicType: 'm' });
            else { if (t.color !== color) add(r, c, nr, nc, { mimicType: 'm' }); break; }
          }
        }
      } else if (target === 't') {
        // Tracing a cat: diagonal steps of at most 3 squares, slipping
        // through friendly pieces but blocked by enemy ones.
        for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
          for (let step = 1; step <= 3; step++) {
            const nr = r + dr * step, nc = c + dc * step;
            if (!inBounds(nr, nc, board)) break;
            if (isBlockedIn(state.blocked, nr, nc)) break;
            const t = board[nr][nc];
            if (!t) add(r, c, nr, nc, { mimicType: 't' });
            else if (t.color !== color) { add(r, c, nr, nc, { mimicType: 't' }); break; }
            // friendly piece: pass through without landing
          }
        }
      } else if (target === 's') {
        // Tracing a soldier: orthogonal steps (move or capture), plus
        // forward-diagonal captures only.
        const dir = color === 'w' ? -1 : 1;
        for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
          const nr = r + dr, nc = c + dc;
          if (!inBounds(nr, nc, board)) continue;
          const t = board[nr][nc];
          if (!t || t.color !== color) add(r, c, nr, nc, { mimicType: 's' });
        }
        for (const dc of [-1, 1]) {
          const nr = r + dir, nc = c + dc;
          if (!inBounds(nr, nc, board)) continue;
          const t = board[nr][nc];
          if (t && t.color !== color) add(r, c, nr, nc, { mimicType: 's' });
        }
      } else if (target === 'b' || target === 'r' || target === 'q') {
        const dirs = [];
        if (target === 'b' || target === 'q') dirs.push([-1,-1], [-1,1], [1,-1], [1,1]);
        if (target === 'r' || target === 'q') dirs.push([-1,0], [1,0], [0,-1], [0,1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr, nc = c + dc;
          while (inBounds(nr, nc, board)) {
            if (isBlockedIn(state.blocked, nr, nc)) break;
            const t = board[nr][nc];
            if (!t) add(r, c, nr, nc, { mimicType: target });
            else { if (t.color !== color) add(r, c, nr, nc, { mimicType: target }); break; }
            nr += dr; nc += dc;
          }
        }
      }
      // target === null (opponent has not moved yet): jester stays put.
    } else { // b, r, q sliders
      const dirs = [];
      if (piece.type === 'b' || piece.type === 'q') dirs.push([-1,-1], [-1,1], [1,-1], [1,1]);
      if (piece.type === 'r' || piece.type === 'q') dirs.push([-1,0], [1,0], [0,-1], [0,1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr, nc = c + dc;
        while (inBounds(nr, nc, board)) {
          if (isBlockedIn(state.blocked, nr, nc)) break;
          const t = board[nr][nc];
          if (!t) add(r, c, nr, nc);
          else { if (t.color !== color) add(r, c, nr, nc); break; }
          nr += dr; nc += dc;
        }
      }
    }
  }
  return moves;
}

/** Mutates `state` by applying `move`. Returns the move (enriched with capturedPiece). */
function applyMove(state, move) {
  const board = state.board;
  const piece = board[move.from.r][move.from.c];
  move.piece = piece ? { ...piece } : move.piece;

  let captured = null;
  if (move.isEnPassant) {
    captured = board[move.from.r][move.to.c];
    board[move.from.r][move.to.c] = null;
  } else if (board[move.to.r][move.to.c]) {
    captured = board[move.to.r][move.to.c];
  }
  move.capturedPiece = captured ? { ...captured } : null;

  board[move.to.r][move.to.c] = {
    type: move.promotion || piece.type,
    color: piece.color
  };
  board[move.from.r][move.from.c] = null;

  // Miner explosion: a captured miner blows up and destroys the capturer, so
  // both pieces leave the board (recorded as move.explodedPiece for the UI's
  // captured trays). This is a single explosion — if the capturer was itself
  // a miner capturing this miner, it dies here without exploding in turn.
  // (The king is never allowed to capture a miner at all: generateLegalMoves.)
  move.explodedPiece = null;
  if (captured && captured.type === 'm') {
    move.explodedPiece = { ...piece };
    board[move.to.r][move.to.c] = null;
  }

  if (move.isCastle === 'K') {
    board[move.to.r][5] = board[move.to.r][7];
    board[move.to.r][7] = null;
  } else if (move.isCastle === 'Q') {
    board[move.to.r][3] = board[move.to.r][0];
    board[move.to.r][0] = null;
  }

  // Castling rights
  const C = state.castling;
  if (piece.type === 'k') {
    if (piece.color === 'w') { C.wK = C.wQ = false; } else { C.bK = C.bQ = false; }
  }
  const rookHome = { '7,0': 'wQ', '7,7': 'wK', '0,0': 'bQ', '0,7': 'bK' };
  const fromKey = move.from.r + ',' + move.from.c;
  const toKey = move.to.r + ',' + move.to.c;
  const standardBoard = board.length === 8 && board[0].length === 8;
  if (standardBoard && rookHome[fromKey]) C[rookHome[fromKey]] = false;
  if (standardBoard && captured && captured.type === 'r' && rookHome[toKey]) C[rookHome[toKey]] = false;

  state.enPassant = move.isDouble
    ? { r: (move.from.r + move.to.r) / 2, c: move.from.c }
    : null;

  if (piece.type === 'p' || move.mimicType === 'p' || captured) state.halfmove = 0; else state.halfmove++;
  if (state.turn === 'b') state.fullmove++;

  // Record this move for the Jester to trace. A jester cannot be traced as
  // "jester": it passes on the pattern it mimicked (its mimicType).
  if (!state.lastMoveByColor) state.lastMoveByColor = { w: null, b: null };
  const oppEntry = state.lastMoveByColor[opponent(piece.color)];
  const effectiveType = piece.type === 'j'
    ? (move.mimicType || (oppEntry && oppEntry.effectiveType) || 'k')
    : piece.type;
  state.lastMoveByColor[piece.color] = {
    type: piece.type,
    effectiveType,
    from: { ...move.from },
    to: { ...move.to }
  };

  // Maintained jester/king trackers only change when one of those pieces
  // itself moved or was captured (promotions of a jester included, since
  // the jester is then gone) — refreshing on every applyMove would rescan
  // the board for every pseudo-legal move in search.
  if (state._jesters && (piece.type === 'j' || (captured && captured.type === 'j') ||
      (move.explodedPiece && move.explodedPiece.type === 'j'))) refreshJesters(state);
  if (state._kings && (piece.type === 'k' || (captured && captured.type === 'k'))) refreshKings(state);
  state.turn = opponent(state.turn);
  return move;
}

// Full legality of one pseudo-legal move: destination restrictions plus
// "own king not left in check". Split out so quiescence search can test
// only its capture moves instead of cloning the board for every move.
// Destination-only restrictions, shared by the clone-based legality test
// (UI) and the make/unmake one (search).
function destIllegal(state, move, color) {
  // Cheese can never be captured, and the enemy king can never be captured
  // either: any move landing on an enemy cheese or king is illegal for
  // every piece (pawns, sliders, knights, jesters tracing any pattern...).
  // (Normal play never reaches king captures because checkmate ends the
  // game first, but modded/fairy positions otherwise allowed them.)
  const destPiece = state.board[move.to.r][move.to.c];
  if (destPiece && destPiece.color !== color && (destPiece.type === 'c' || destPiece.type === 'k')) return true;
  // A king may never capture a miner (it would explode and destroy the
  // capturer — the king is exempt). Every other piece may capture it.
  if (destPiece && destPiece.color !== color && destPiece.type === 'm' &&
      move.piece && move.piece.type === 'k') return true;
  return false;
}

function isLegalMove(state, move, color) {
  if (destIllegal(state, move, color)) return false;
  if (move.isCastle) {
    const enemy = opponent(color);
    const passingC = move.isCastle === 'K' ? 5 : 3;
    if (isSquareAttacked(state.board, move.from.r, move.from.c, enemy, state) ||
        isSquareAttacked(state.board, move.from.r, passingC, enemy, state)) return false;
  }
  const next = cloneState(state);
  applyMove(next, cloneMove(move));
  return !isInCheckAfterMove(next, color, state);
}

function generateLegalMoves(state, color) {
  const legal = [];
  for (const move of generatePseudoMoves(state, color)) {
    if (isLegalMove(state, move, color)) legal.push(move);
  }
  return legal;
}

// Existence check only: stops at the first legal move. Used by quiescence
// search to tell "actually terminal" from "standing pat is fine".
function anyLegalMove(state, color) {
  for (const move of generatePseudoMoves(state, color)) {
    if (isLegalMoveInPlace(state, move, color)) return true;
  }
  return false;
}

/* ---- Make/unmake for search ----
   Clone-per-move generation was the engine's speed ceiling (every node
   cloned the whole board once per pseudo-legal move). Search now mutates
   one cloned root state in place and undoes each move afterwards — every
   loop that makes a move undoes it in a `finally`, so even a search
   timeout unwinding the stack leaves the state exactly as it found it.
   The root entry points clone the live game state first, so the game
   itself is never the object being mutated. */
function makeMove(state, move) {
  const undo = {
    move,
    piece: state.board[move.from.r][move.from.c] ? { ...state.board[move.from.r][move.from.c] } : null,
    prevCastling: { ...state.castling },
    prevEnPassant: state.enPassant ? { ...state.enPassant } : null,
    prevHalfmove: state.halfmove,
    prevFullmove: state.fullmove,
    prevTurn: state.turn,
    prevLastW: state.lastMoveByColor ? state.lastMoveByColor.w : null,
    prevLastB: state.lastMoveByColor ? state.lastMoveByColor.b : null,
    prevJesters: state._jesters || null,
    prevKings: state._kings || null,
    applied: null,
    captured: null
  };
  const applied = cloneMove(move);
  applyMove(state, applied);
  undo.applied = applied;
  undo.captured = applied.capturedPiece ? { ...applied.capturedPiece } : null;
  return undo;
}

function unmakeMove(state, undo) {
  const move = undo.move;
  const applied = undo.applied;
  state.castling = undo.prevCastling;
  state.enPassant = undo.prevEnPassant;
  state.halfmove = undo.prevHalfmove;
  state.fullmove = undo.prevFullmove;
  state.turn = undo.prevTurn;
  if (state.lastMoveByColor) {
    state.lastMoveByColor.w = undo.prevLastW;
    state.lastMoveByColor.b = undo.prevLastB;
  }
  if (undo.prevJesters) state._jesters = undo.prevJesters;
  if (undo.prevKings) state._kings = undo.prevKings;
  if (applied && applied.isCastle === 'K') {
    state.board[move.to.r][7] = state.board[move.to.r][5];
    state.board[move.to.r][5] = null;
  } else if (applied && applied.isCastle === 'Q') {
    state.board[move.to.r][0] = state.board[move.to.r][3];
    state.board[move.to.r][3] = null;
  }
  state.board[move.to.r][move.to.c] = null;
  if (undo.captured) {
    if (applied && applied.isEnPassant) state.board[move.from.r][move.to.c] = { ...undo.captured };
    else state.board[move.to.r][move.to.c] = { ...undo.captured };
  }
  state.board[move.from.r][move.from.c] = undo.piece ? { ...undo.piece } : null;
}

// Legality by making the move in place and checking the king, with the
// pre-move jester pattern (exactly the discipline of isInCheckAfterMove).
function isLegalMoveInPlace(state, move, color) {
  if (destIllegal(state, move, color)) return false;
  if (move.isCastle) {
    const enemy = opponent(color);
    const passingC = move.isCastle === 'K' ? 5 : 3;
    if (isSquareAttacked(state.board, move.from.r, move.from.c, enemy, state) ||
        isSquareAttacked(state.board, move.from.r, passingC, enemy, state)) return false;
  }
  const patternState = {
    blocked: state.blocked,
    lastMoveByColor: state.lastMoveByColor
      ? { w: state.lastMoveByColor.w, b: state.lastMoveByColor.b } : null
  };
  const undo = makeMove(state, move);
  try {
    const k = kingPosition(state, color);
    return !k || !isSquareAttacked(state.board, k.r, k.c, opponent(color), patternState, state);
  } finally {
    unmakeMove(state, undo);
  }
}

function generateLegalMovesInPlace(state, color) {
  const legal = [];
  for (const move of generatePseudoMoves(state, color)) {
    if (isLegalMoveInPlace(state, move, color)) legal.push(move);
  }
  return legal;
}

function insufficientMaterial(state) {
  const pieces = [];
  for (let r = 0; r < state.board.length; r++) for (let c = 0; c < state.board[r].length; c++) {
    const p = state.board[r][c];
    if (p && p.type !== 'k') pieces.push(p.type);
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0] === 'b' || pieces[0] === 'n' || pieces[0] === 't')) return true; // cat is colour-bound like a bishop
  return false;
}

function gameStatus(state) {
  const legal = generateLegalMoves(state, state.turn);
  const inCheck = isInCheck(state, state.turn);
  if (legal.length === 0) {
    if (inCheck) return { over: true, winner: opponent(state.turn), reason: 'checkmate', inCheck, legalCount: 0 };
    return { over: true, winner: null, reason: 'stalemate', inCheck, legalCount: 0 };
  }
  if (state.halfmove >= 100) return { over: true, winner: null, reason: 'fifty-move rule', inCheck, legalCount: legal.length };
  if (insufficientMaterial(state)) return { over: true, winner: null, reason: 'insufficient material', inCheck, legalCount: legal.length };
  return { over: false, winner: null, reason: null, inCheck, legalCount: legal.length };
}

function toSAN(stateBefore, move, stateAfter) {
  const sanRows = stateBefore.board.length;
  if (move.isCastle === 'K') {
    var san = 'O-O';
  } else if (move.isCastle === 'Q') {
    var san = 'O-O-O';
  } else {
    const piece = move.piece || stateBefore.board[move.from.r][move.from.c];
    const isCapture = !!move.capturedPiece || move.isEnPassant ||
      !!stateBefore.board[move.to.r][move.to.c];
    let s = '';
    if (piece.type === 'p') {
      if (isCapture) s += FILES[move.from.c] + 'x';
      s += squareName(move.to.r, move.to.c, sanRows);
      if (move.promotion) s += '=' + move.promotion.toUpperCase();
    } else {
      s += piece.type.toUpperCase().replace('K', 'K');
      // Disambiguation: other same-type pieces that can also reach the target
      const rivals = generateLegalMoves(stateBefore, piece.color).filter(m =>
        m.piece.type === piece.type &&
        !(m.from.r === move.from.r && m.from.c === move.from.c) &&
        m.to.r === move.to.r && m.to.c === move.to.c);
      if (rivals.length > 0) {
        const sameFile = rivals.some(m => m.from.c === move.from.c);
        const sameRank = rivals.some(m => m.from.r === move.from.r);
        if (!sameFile) s += FILES[move.from.c];
        else if (!sameRank) s += String(sanRows - move.from.r);
        else s += squareName(move.from.r, move.from.c, sanRows);
      }
      if (isCapture) s += 'x';
      s += squareName(move.to.r, move.to.c, sanRows);
      if (move.promotion) s += '=' + move.promotion.toUpperCase(); // jester tracing a pawn
    }
    san = s;
  }
  const opp = stateAfter.turn;
  if (isInCheck(stateAfter, opp)) {
    san += generateLegalMoves(stateAfter, opp).length === 0 ? '#' : '+';
  }
  return san;
}

function boardToFEN(state) {
  // FEN describes only the standard empty-or-occupied 8x8 board.
  if (state.board.length !== 8 || state.board[0].length !== 8 || anyBlocked(state.blocked)) return null;
  let placement = '';
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) { empty++; continue; }
      if (p.type === 'j' || p.type === 'c' || p.type === 'm' || p.type === 't' || p.type === 's') return null; // nonstandard pieces: no FEN
      if (empty) { placement += empty; empty = 0; }
      placement += p.color === 'w' ? p.type.toUpperCase() : p.type;
    }
    if (empty) placement += empty;
    if (r < 7) placement += '/';
  }
  let castling = '';
  if (state.castling.wK) castling += 'K';
  if (state.castling.wQ) castling += 'Q';
  if (state.castling.bK) castling += 'k';
  if (state.castling.bQ) castling += 'q';
  if (!castling) castling = '-';
  const ep = state.enPassant ? squareName(state.enPassant.r, state.enPassant.c) : '-';
  return placement + ' ' + state.turn + ' ' + castling + ' ' + ep + ' ' + state.halfmove + ' ' + state.fullmove;
}

/* ---------------- AI (minimax + alpha-beta) ---------------- */

function evaluate(state) {
  if (insufficientMaterial(state)) return 0; // drawn however the kings sit
  // First pass: kings, pawns and material phase, which together decide how
  // much endgame king table to blend in (tapered by remaining material).
  const kings = {};
  const pawns = { w: [], b: [] };
  let queens = 0, nonPawnMaterial = 0;
  const eRows = state.board.length, eCols = state.board[0] ? state.board[0].length : 0;
  const pawnFiles = { w: Array(eCols).fill(0), b: Array(eCols).fill(0) };
  for (const col of ['w', 'b']) for (const pwn of pawns[col]) pawnFiles[col][pwn.c]++;
  for (let r = 0; r < eRows; r++) for (let c = 0; c < eCols; c++) {
    const p = state.board[r][c];
    if (!p) continue;
    if (p.type === 'k') kings[p.color] = { r, c };
    else if (p.type === 'p') pawns[p.color].push({ r, c });
    else {
      nonPawnMaterial += VALUES[p.type];
      if (p.type === 'q') queens++;
    }
  }
  const endgameWeight = queens === 0 ? 1
    : Math.max(0, Math.min(1, (4000 - nonPawnMaterial) / 2000));
  const isPassed = (color, r, c) => {
    const enemy = pawns[opponent(color)];
    return !enemy.some(ep => Math.abs(ep.c - c) <= 1 && (color === 'w' ? ep.r < r : ep.r > r));
  };
  // Squares attacked by each side's pawns (for the hanging-piece term) and a
  // cheap pseudo-legal mobility count (empty/enemy landing squares, blocked
  // by removed squares and friendly pieces; the cat slips past friendly
  // pieces without counting them as landings, exactly as it moves).
  const eBoard = state.board;
  const pawnAtk = {
    w: Array.from({ length: eRows }, () => Array(eCols).fill(0)),
    b: Array.from({ length: eRows }, () => Array(eCols).fill(0))
  };
  for (const col of ['w', 'b']) {
    const dir = col === 'w' ? -1 : 1;
    for (const pwn of pawns[col]) for (const dc of [-1, 1]) {
      const nr = pwn.r + dir, nc = pwn.c + dc;
      if (nr >= 0 && nr < eRows && nc >= 0 && nc < eCols) pawnAtk[col][nr][nc]++;
    }
  }
  const mobilityCount = (type, color, r, c) => {
    let n = 0;
    const lands = (nr, nc) => {
      if (nr < 0 || nr >= eRows || nc < 0 || nc >= eCols) return false;
      if (isBlockedIn(state.blocked, nr, nc)) return false;
      const t = eBoard[nr][nc];
      return !t || t.color !== color;
    };
    if (type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      if (lands(r + dir, c) && !eBoard[r + dir][c]) n++;
      for (const dc of [-1, 1]) {
        const t = inBounds(r + dir, c + dc, eBoard) ? eBoard[r + dir][c + dc] : null;
        if (t && t.color !== color) n++;
      }
    } else if (type === 'n' || type === 'k' || type === 'c' || type === 's') {
      const offsets = type === 'n'
        ? [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]
        : type === 's'
          ? [[-1,0],[1,0],[0,-1],[0,1]]
          : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for (const [dr, dc] of offsets) if (lands(r + dr, c + dc)) n++;
      if (type === 's') { // plus forward-diagonal captures only
        const dir = color === 'w' ? -1 : 1;
        for (const dc of [-1, 1]) {
          const t = inBounds(r + dir, c + dc, eBoard) ? eBoard[r + dir][c + dc] : null;
          if (t && t.color !== color) n++;
        }
      }
    } else if (type === 'b' || type === 'r' || type === 'q' || type === 'm' || type === 't') {
      const dirs = [];
      if (type === 'b' || type === 't' || type === 'q') dirs.push([-1,-1], [-1,1], [1,-1], [1,1]);
      if (type === 'r' || type === 'm' || type === 'q') dirs.push([-1,0], [1,0], [0,-1], [0,1]);
      const maxStep = (type === 'm' || type === 't') ? 3 : Math.max(eRows, eCols);
      for (const [dr, dc] of dirs) {
        for (let step = 1; step <= maxStep; step++) {
          const nr = r + dr * step, nc = c + dc * step;
          if (nr < 0 || nr >= eRows || nc < 0 || nc >= eCols) break;
          if (isBlockedIn(state.blocked, nr, nc)) break;
          const t = eBoard[nr][nc];
          if (!t) { n++; continue; }
          if (t.color !== color) { n++; break; }
          if (type !== 't') break; // friendly piece blocks (cats slip past)
        }
      }
    }
    return n;
  };
  const bishopCounts = { w: 0, b: 0 };
  const rookPosts = []; // rooks (and miners) for the open-file terms below
  let score = 0;
  for (let r = 0; r < eRows; r++) for (let c = 0; c < eCols; c++) {
    const p = state.board[r][c];
    if (!p) continue;
    const mirror = p.color === 'w' ? r : eRows - 1 - r;
    // Piece-square tables are 8x8; squares outside that range score 0 PST.
    const inPst = mirror >= 0 && mirror < 8 && c < 8;
    let pst = inPst ? PST[p.type][mirror][c] : 0;
    if (inPst && p.type === 'k' && endgameWeight > 0) {
      pst += (KING_PST_ENDGAME[mirror][c] - pst) * endgameWeight;
    }
    let v = VALUES[p.type] + pst;
    if (p.type === 'p' && isPassed(p.color, r, c)) {
      const advanced = Math.max(0, Math.min(5, p.color === 'w' ? eRows - 2 - r : r - 1));
      v += PASSED_PAWN_BONUS[advanced];
      // Support the passer: a king standing next to its passed pawn is worth
      // a few points more, which steers king-and-pawn endgames the right way.
      const king = kings[p.color];
      if (king) {
        const dist = Math.max(Math.abs(king.r - r), Math.abs(king.c - c));
        if (dist <= 2) v += (3 - dist) * 5;
      }
    }
    // Mobility: reachable squares a piece actually has (a trapped bishop or
    // a boxed-in rook is worth less than the same piece in the open). A
    // jester only counts the pattern mobility while its owner is to move —
    // any other move by the opponent replaces the pattern first.
    if (p.type === 'j') {
      if (state.turn === p.color && state.lastMoveByColor) {
        const patEntry = state.lastMoveByColor[opponent(p.color)];
        const pat = patEntry && patEntry.effectiveType;
        if (pat && pat !== 'j') {
          v += (MOBILITY_WEIGHT[pat] || 2) * mobilityCount(pat, p.color, r, c);
          // ...and the jester is briefly worth its pattern, not its base value.
          if (JESTER_PATTERN_VALUES[pat]) v += Math.round((JESTER_PATTERN_VALUES[pat] - VALUES.j) * 0.5);
        }
      }
    } else {
      v += (MOBILITY_WEIGHT[p.type] || 2) * mobilityCount(p.type, p.color, r, c);
    }
    // Hanging to an enemy pawn and undefended by an own pawn: dock a slice
    // of the piece's value. Miners are exempt (capturing one destroys the
    // capturer — being attacked by a pawn is a trap, not a weakness) and so
    // is cheese (it can never be captured at all).
    if (p.type !== 'k' && p.type !== 'c' && p.type !== 'm') {
      if (pawnAtk[opponent(p.color)][r][c] > 0 && pawnAtk[p.color][r][c] === 0) {
        v -= Math.round(VALUES[p.type] * 0.10);
      }
    }
    // Cheese works best huddled by its own king (a shield the enemy can
    // never capture) and as an attacker next to the enemy king.
    if (p.type === 'c') {
      const ownKing = kings[p.color], foeKing = kings[opponent(p.color)];
      if (ownKing) {
        const d = Math.max(Math.abs(ownKing.r - r), Math.abs(ownKing.c - c));
        if (d === 1) v += 18; else if (d === 2) v += 10;
      }
      if (foeKing) {
        const d = Math.max(Math.abs(foeKing.r - r), Math.abs(foeKing.c - c));
        v += Math.max(0, 10 - d * 3);
      }
    }
    if (p.type === 'b') bishopCounts[p.color]++;
    if (p.type === 'r' || p.type === 'm') rookPosts.push({ color: p.color, r, c, type: p.type });
    score += p.color === 'w' ? v : -v;
  }
  // Bishop pair: two bishops cover both colours and are worth more than
  // the sum of their tables.
  if (bishopCounts.w >= 2) score += 30;
  if (bishopCounts.b >= 2) score -= 30;
  // Pawn structure: doubled pawns are weaker, and a pawn with no friendly
  // pawn on either neighbouring file (isolated) can never be defended by one.
  for (const col of ['w', 'b']) {
    const sign = col === 'w' ? 1 : -1;
    for (let c = 0; c < eCols; c++) {
      const cnt = pawnFiles[col][c];
      if (!cnt) continue;
      if (cnt > 1) score -= sign * (cnt - 1) * 12;
      const neighbour = (c > 0 && pawnFiles[col][c - 1] > 0) || (c < eCols - 1 && pawnFiles[col][c + 1] > 0);
      if (!neighbour) score -= sign * cnt * 12;
    }
  }
  // Rook posts: a rook (half credit for a miner) is stronger on an open file,
  // a little stronger on a semi-open file, and on the penultimate rank.
  for (const rp of rookPosts) {
    const sign = rp.color === 'w' ? 1 : -1;
    const ownPawns = pawnFiles[rp.color][rp.c] > 0;
    const foePawns = pawnFiles[opponent(rp.color)][rp.c] > 0;
    let bonus = 0;
    if (!ownPawns && !foePawns) bonus = rp.type === 'r' ? 15 : 8;
    else if (!ownPawns && foePawns) bonus = rp.type === 'r' ? 7 : 3;
    if (rp.type === 'r' && (rp.color === 'w' ? rp.r === 1 : rp.r === eRows - 2)) bonus += 10;
    score += sign * bonus;
  }
  // King shelter (middlegame only, fading with the tapered king table):
  // own pawns beside/in front of the king are a shield; a king standing on
  // a file with no own pawn gives the enemy a free highway in.
  {
    const mgWeight = 1 - endgameWeight;
    if (mgWeight > 0) for (const col of ['w', 'b']) {
      const king = kings[col];
      if (!king) continue;
      const sign = col === 'w' ? 1 : -1;
      const front = col === 'w' ? -1 : 1;
      let shield = 0;
      const isOwnPawn = (rr, cc) => rr >= 0 && rr < eRows && cc >= 0 && cc < eCols &&
        eBoard[rr][cc] && eBoard[rr][cc].type === 'p' && eBoard[rr][cc].color === col;
      for (const dc of [-1, 0, 1]) if (isOwnPawn(king.r + front, king.c + dc)) shield++;
      for (const dc of [-1, 1]) if (isOwnPawn(king.r, king.c + dc)) shield++;
      let shelter = Math.min(3, shield) * 7 * mgWeight;
      if (pawnFiles[col][king.c] === 0) shelter -= 10 * mgWeight;
      score += sign * shelter;
    }
  }
  // Mop-up: when a side is up a rook or more, reward closing the distance
  // between the kings and herding the losing king to the edge. The amounts
  // are small next to a rook, so this only breaks ties between moves that
  // keep the material — exactly the shuffling that wastes won endgames.
  if (kings.w && kings.b && Math.abs(score) >= VALUES.r) {
    const kingDist = Math.abs(kings.w.r - kings.b.r) + Math.abs(kings.w.c - kings.b.c);
    const edgeDist = k => Math.min(k.r, eRows - 1 - k.r, k.c, eCols - 1 - k.c);
    if (score > 0) score += (14 - kingDist) * 8 + (3 - edgeDist(kings.b)) * 10;
    else score -= (14 - kingDist) * 8 + (3 - edgeDist(kings.w)) * 10;
  }
  return Math.round(score);
}

/* ---- Transposition table + move-ordering heuristics ----
   The table is what lets the Cheese Guide search several plies deeper in
   the same wall-clock budget: iterative deepening re-searches the same
   positions at every depth, and transpositions reached by different move
   orders collapse into one subtree. Keys must capture everything that
   changes how a position plays: pieces, removed (blocked) squares, side
   to move, castling rights, the en-passant target, and — when a jester is
   present — the patterns both jesters are currently tracing. Mate scores
   are stored ply-adjusted so a mate found deep still reports correctly
   when the same entry is hit from a shallower ply. */
const TT_LIMIT = 600000;
const transpositionTable = new Map();
let searchKillers = [];
let searchHistory = new Map();
let searchNodes = 0;

function moveKey(m) { return m.from.r + ',' + m.from.c + '-' + m.to.r + ',' + m.to.c; }
function sameMove(a, b) {
  return !!a && !!b &&
    a.from.r === b.from.r && a.from.c === b.from.c &&
    a.to.r === b.to.r && a.to.c === b.to.c &&
    (a.promotion || null) === (b.promotion || null) &&
    (a.mimicType || null) === (b.mimicType || null) &&
    (a.isCastle || null) === (b.isCastle || null) &&
    !!a.isEnPassant === !!b.isEnPassant;
}
function encodeMove(m) {
  return m ? {
    from: { r: m.from.r, c: m.from.c }, to: { r: m.to.r, c: m.to.c },
    promotion: m.promotion || null, mimicType: m.mimicType || null,
    isCastle: m.isCastle || null, isEnPassant: !!m.isEnPassant, isDouble: !!m.isDouble
  } : null;
}
function ttKey(state) {
  const rows = state.board.length, cols = state.board[0] ? state.board[0].length : 0;
  let key = '', hasJester = false;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (isBlockedIn(state.blocked, r, c)) { key += '#'; continue; }
    const p = state.board[r][c];
    if (!p) { key += '.'; continue; }
    if (p.type === 'j') hasJester = true;
    key += p.color === 'w' ? p.type.toUpperCase() : p.type;
  }
  const C = state.castling || {};
  key += '|' + rows + 'x' + cols + state.turn +
    (C.wK ? 'K' : '') + (C.wQ ? 'Q' : '') + (C.bK ? 'k' : '') + (C.bQ ? 'q' : '') +
    '|' + (state.enPassant ? state.enPassant.r * cols + state.enPassant.c : '-');
  if (hasJester && state.lastMoveByColor) {
    const lw = state.lastMoveByColor.w, lb = state.lastMoveByColor.b;
    key += '|' + (lw && lw.effectiveType ? lw.effectiveType : '-') + (lb && lb.effectiveType ? lb.effectiveType : '-');
  }
  return key;
}
function ttStoreAdjust(score, ply) {
  if (score > MATE_SCORE - 1000) return score + ply;
  if (score < -MATE_SCORE + 1000) return score - ply;
  return score;
}
function ttProbeAdjust(score, ply) {
  if (score > MATE_SCORE - 1000) return score - ply;
  if (score < -MATE_SCORE + 1000) return score + ply;
  return score;
}
function resetSearchHeuristics() {
  searchKillers = [];
  searchHistory = new Map();
  if (transpositionTable.size > TT_LIMIT) transpositionTable.clear();
}
function addKiller(ply, move) {
  const list = searchKillers[ply] || (searchKillers[ply] = []);
  if (list.some(k => sameMove(k, move))) return;
  list.unshift(encodeMove(move));
  if (list.length > 2) list.length = 2;
}
function addHistory(move, depth) {
  const key = moveKey(move);
  searchHistory.set(key, (searchHistory.get(key) || 0) + depth * depth);
}

// MVV-LVA for captures/promotions, then the TT move, killers and history
// for quiet moves. Ordering is what makes alpha-beta prune: a good first
// move turns most of the tree into cheap refutations.
function orderMoves(state, moves, ttMove, killerPly) {
  const killers = (ttMove === undefined && killerPly === undefined)
    ? null
    : (searchKillers && killerPly !== undefined ? searchKillers[killerPly] : null);
  return moves
    .map(m => {
      let s;
      const dest = state.board[m.to.r][m.to.c];
      const attackerType = (m.piece || state.board[m.from.r][m.from.c]).type;
      if (ttMove && sameMove(m, ttMove)) {
        s = 10000000;
      } else if (m.promotion || m.isEnPassant || dest) {
        const victim = m.isEnPassant ? VALUES.p : (dest ? VALUES[dest.type] : 0);
        s = 1000000 + victim * 10 - VALUES[attackerType];
        if (m.promotion) s += m.promotion === 'q' ? 9000 : (VALUES[m.promotion] || 0);
        // Capturing a miner destroys the capturer, so demote rich captures
        // of it below ordinary captures (the search still scores the line
        // exactly — this is only about trying the good moves first).
        if (dest && dest.type === 'm') s -= VALUES[attackerType] * 2;
      } else {
        s = 0;
        if (killers) {
          const idx = killers.findIndex(k => sameMove(m, k));
          if (idx >= 0) s = 900000 - idx * 100000;
        }
        if (!s && searchHistory) s = Math.min(800000, searchHistory.get(moveKey(m)) || 0);
      }
      return { m, s };
    })
    .sort((a, b) => b.s - a.s)
    .map(x => x.m);
}

// Optional wall-clock deadline for iterative deepening (Cheese Guide only;
// null for the Elo bots). When it fires the search throws this sentinel and
// the caller keeps the best move from the last fully completed depth.
let searchDeadline = null;
let searchNodeCount = 0;
const SEARCH_TIMEOUT = { searchTimeout: true };
function checkSearchDeadline() {
  if (searchDeadline !== null && (++searchNodeCount & 511) === 0 && Date.now() >= searchDeadline) {
    throw SEARCH_TIMEOUT;
  }
}

function qsearch(state, alpha, beta, ply) {
  searchNodes++;
  checkSearchDeadline();
  ply = ply || 0;
  if (ply >= 64) return evaluate(state); // safety valve against endless check/capture chains
  const inCheck = isInCheck(state, state.turn);
  const maximizing = state.turn === 'w';
  if (!inCheck) {
    if (state.halfmove >= 100) return 0; // fifty-move rule (mate is impossible out of check)
    const standPat = evaluate(state);
    // Standing pat is only sound if a legal move exists (otherwise this is
    // stalemate, worth 0, not the static eval). anyLegalMove usually finds
    // one immediately, so this stays cheap.
    if (maximizing) {
      if (standPat >= beta) return anyLegalMove(state, state.turn) ? standPat : 0;
      alpha = Math.max(alpha, standPat);
    } else {
      if (standPat <= alpha) return anyLegalMove(state, state.turn) ? standPat : 0;
      beta = Math.min(beta, standPat);
    }
    // Only captures/promotions are searched — and only those are tested for
    // legality, instead of cloning the board for every pseudo-legal move.
    const captures = orderMoves(state, generatePseudoMoves(state, state.turn)
      .filter(m => m.isEnPassant || m.promotion || state.board[m.to.r][m.to.c])
      .filter(m => isLegalMoveInPlace(state, m, state.turn)));
    if (captures.length === 0) {
      return anyLegalMove(state, state.turn) ? standPat : 0;
    }
    let best = standPat;
    for (const m of captures) {
      const undo = makeMove(state, m);
      let score;
      try { score = qsearch(state, alpha, beta, ply + 1); } finally { unmakeMove(state, undo); }
      if (maximizing) {
        best = Math.max(best, score); alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, score); beta = Math.min(beta, best);
      }
      if (alpha >= beta) break;
    }
    return best;
  }
  // In check there is no stand-pat: every legal evasion must be searched,
  // or the engine would happily "stand pat" out of a mating net and miseval
  // every checking line that reaches the horizon.
  const moves = generateLegalMovesInPlace(state, state.turn);
  if (moves.length === 0) {
    // Ply-adjusted like the main search, so a faster mate always outranks
    // a slower one instead of tying with it at exactly MATE_SCORE.
    const mate = MATE_SCORE - ply;
    return maximizing ? -mate : mate;
  }
  if (state.halfmove >= 100) return 0;
  const ordered = orderMoves(state, moves);
  let best = maximizing ? -Infinity : Infinity;
  for (const m of ordered) {
    const undo = makeMove(state, m);
    let score;
    try { score = qsearch(state, alpha, beta, ply + 1); } finally { unmakeMove(state, undo); }
    if (maximizing) {
      best = Math.max(best, score); alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score); beta = Math.min(beta, best);
    }
    if (alpha >= beta) break;
  }
  return best;
}

function search(state, depth, alpha, beta, ply, extensionsUsed) {
  searchNodes++;
  checkSearchDeadline();
  ply = ply || 0;
  if (depth <= 0) return qsearch(state, alpha, beta, ply);
  const moves = generateLegalMovesInPlace(state, state.turn);
  if (moves.length === 0) {
    if (isInCheck(state, state.turn)) {
      return state.turn === 'w' ? -MATE_SCORE + ply : MATE_SCORE - ply; // mated side loses
    }
    return 0; // stalemate
  }
  if (state.halfmove >= 100) return 0; // fifty-move rule: a won game left too long is drawn
  const maximizing = state.turn === 'w';
  const inCheck = isInCheck(state, state.turn);
  // Check extension: a side that is in check gets one extra ply to find its
  // evasion, so forced mates are not lost at the horizon. Extensions are
  // budgeted per line so a perpetual-check sequence cannot recurse forever.
  const extend = inCheck && (extensionsUsed || 0) < 2;
  const effDepth = extend ? depth + 1 : depth;
  const childDepth = effDepth - 1;
  const childExtensions = extend ? (extensionsUsed || 0) + 1 : (extensionsUsed || 0);

  // Transposition table probe (mate scores are ply-adjusted on the way in).
  const origAlpha = alpha, origBeta = beta;
  const key = ttKey(state);
  const entry = transpositionTable.get(key);
  let ttMove = entry && entry.m ? entry.m : null;
  if (entry && entry.d >= effDepth) {
    const s = ttProbeAdjust(entry.s, ply);
    if (entry.f === 0) return s; // exact
    if (entry.f === 1) alpha = Math.max(alpha, s); else beta = Math.min(beta, s); // lower / upper bound
    if (alpha >= beta) return s;
  }

  const ordered = orderMoves(state, moves, ttMove, ply);
  let best = maximizing ? -Infinity : Infinity;
  let bestMove = null;
  for (const m of ordered) {
    const undo = makeMove(state, m);
    let score;
    try { score = search(state, childDepth, alpha, beta, ply + 1, childExtensions); } finally { unmakeMove(state, undo); }
    if (maximizing ? score > best : score < best) { best = score; bestMove = m; }
    if (maximizing) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
    if (alpha >= beta) {
      // Beta cutoff: reward quiet moves that refuted the search.
      const isCapture = m.isEnPassant || m.promotion || state.board[m.to.r][m.to.c];
      if (!isCapture) { addKiller(ply, m); addHistory(m, effDepth); }
      break;
    }
  }
  // Store (exact / lower / upper bound against the original window).
  if (!entry || effDepth >= entry.d) {
    const flag = best <= origAlpha ? 2 : best >= origBeta ? 1 : 0;
    transpositionTable.set(key, { d: effDepth, s: ttStoreAdjust(best, ply), f: flag, m: encodeMove(bestMove) });
  }
  return best;
}

// Scores every root move, keeping the alpha-beta window for speed — but a
// score that merely *equals* the current best under a narrowed window is
// only a bound, not proof of a tie (the move may be strictly worse, with
// its true score anywhere below the window). The old root loop treated
// those bounds as ties and picked randomly among them, frequently
// returning a move a pawn or more worse than the best one found. Suspected
// ties are re-searched with a full window to get their exact score.
function searchRootMoves(state, depth, orderedMoves) {
  const maximizing = state.turn === 'w';
  let bestScore = maximizing ? -Infinity : Infinity;
  let bestMoves = [];
  let alpha = -Infinity, beta = Infinity;
  const scoreMove = (m, a, b) => {
    const undo = makeMove(state, m);
    try { return search(state, depth - 1, a, b, 1); } finally { unmakeMove(state, undo); }
  };
  for (const m of orderedMoves) {
    const windowNarrowed = maximizing ? alpha > -Infinity : beta < Infinity;
    let score = scoreMove(m, alpha, beta);
    if (score === bestScore && windowNarrowed) {
      score = scoreMove(m, -Infinity, Infinity); // exact re-search to verify the tie
    }
    if (maximizing ? score > bestScore : score < bestScore) { bestScore = score; bestMoves = [m]; }
    else if (score === bestScore) bestMoves.push(m);
    if (maximizing) alpha = Math.max(alpha, score); else beta = Math.min(beta, score);
  }
  return { bestScore, bestMoves };
}

// Rebuilds the principal variation from the transposition table: follow
// each position's stored best move. Best-effort — stops when the table has
// no entry, a position repeats, or the game ends.
function extractPV(state, firstMove, maxPlies) {
  const pv = [];
  let cur = cloneState(state);
  let move = firstMove;
  const seen = new Set();
  for (let ply = 0; ply < (maxPlies || 8) && move; ply++) {
    const chosen = generateLegalMoves(cur, cur.turn).find(m => sameMove(m, move));
    if (!chosen) break;
    const after = cloneState(cur);
    const applied = cloneMove(chosen);
    applyMove(after, applied);
    pv.push(toSAN(cur, applied, after));
    cur = after;
    if (gameStatus(cur).over) break;
    const key = ttKey(cur);
    if (seen.has(key)) break;
    seen.add(key);
    const entry = transpositionTable.get(key);
    move = entry && entry.m ? entry.m : null;
  }
  return pv;
}

function findBestMove(inputState, depth, opts) {
  const blunderChance = (opts && opts.chance) || 0;   // Elo bots: chance to play a sub-optimal move
  const blunderWindow = (opts && opts.window) || 0;   // ...chosen among moves within this many centipawns of best
  resetSearchHeuristics();
  searchNodes = 0;
  const state = cloneState(inputState); // search mutates in place (make/unmake); keep the game untouched
  const moves = orderMoves(state, generateLegalMoves(state, state.turn));
  if (moves.length === 0) return null;
  const maximizing = state.turn === 'w';
  const root = searchRootMoves(state, depth, moves);
  const bestScore = root.bestScore;
  const bestMoves = root.bestMoves;
  // Elo bots: weaker bots sometimes pick a sub-optimal move (within the
  // bot's centipawn window of best, scored at this bot's search depth) so
  // they feel beatable/human. Stronger bots blunder rarely and narrowly.
  if (blunderChance > 0 && blunderWindow > 0 && moves.length > 1 && Math.random() < blunderChance) {
    const scored = moves.map(m => {
      const undo = makeMove(state, m);
      let s;
      try { s = search(state, depth - 1, -Infinity, Infinity, 1); } finally { unmakeMove(state, undo); }
      return { m, s };
    });
    scored.sort((a, b) => maximizing ? b.s - a.s : a.s - b.s);
    const best = scored[0].s;
    const pool = scored.filter(x => Math.abs(x.s - best) <= blunderWindow);
    return pool[Math.floor(Math.random() * pool.length)].m;
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

// Position shape used by the Cheese Guide to decide how deep it can afford
// to look: endgames have few pieces (and low branching), so the same time
// buys many more plies than it does in the middlegame.
function positionStats(state) {
  let pieces = 0, queens = 0, nonPawnMaterial = 0;
  for (let r = 0; r < state.board.length; r++) for (let c = 0; c < state.board[r].length; c++) {
    const p = state.board[r][c];
    if (!p) continue;
    pieces++;
    if (p.type === 'q') queens++;
    if (p.type !== 'p' && p.type !== 'k') nonPawnMaterial += VALUES[p.type];
  }
  return { pieces, queens, nonPawnMaterial };
}

function isEndgamePosition(state) {
  const s = positionStats(state);
  return s.queens === 0 || s.nonPawnMaterial <= 3000 || s.pieces <= 12;
}

// Search plan for the offline Cheese Guide: iterative deepening under a
// wall-clock budget in EVERY phase (the middlegame used to be capped at a
// flat depth 3, which is where blunders live). The budget caps how long
// the page freezes while thinking; the depth cap stops trivial positions
// (mate in 1, K+P vs K) from burning the whole budget. Earlier depths are
// reused via the transposition table, so deepening is nearly free until
// the search genuinely leaves known territory.
function cheeseGuidePlan(state) {
  const { pieces } = positionStats(state);
  if (pieces <= 4) return { maxDepth: 14, timeLimitMs: 600, startDepth: 2 };
  if (pieces <= 6) return { maxDepth: 12, timeLimitMs: 700, startDepth: 2 };
  if (pieces <= 10) return { maxDepth: 10, timeLimitMs: 850, startDepth: 2 };
  if (pieces <= 16) return { maxDepth: 8, timeLimitMs: 1000, startDepth: 2 };
  if (pieces <= 24) return { maxDepth: 7, timeLimitMs: 1200, startDepth: 2 };
  return { maxDepth: 7, timeLimitMs: 1350, startDepth: 2 };
}

// Human-readable score for the guide status line, from the SEARCH score
// (not a one-ply static eval of the resulting position). `side` is the
// root mover; mate distances come from the ply-adjusted mate scores.
function formatGuideScore(score, side) {
  const sideScore = side === 'w' ? score : -score;
  if (Math.abs(sideScore) >= MATE_SCORE - 1000) {
    const plies = MATE_SCORE - Math.abs(sideScore);
    const moves = Math.max(1, Math.ceil(plies / 2));
    return sideScore > 0 ? '# mate in ' + moves : 'mated in ' + moves;
  }
  const pawns = sideScore / 100;
  return Math.abs(pawns) < 0.05 ? 'equal' : (pawns > 0 ? '+' : '') + pawns.toFixed(2);
}

// SAN line for a UCI sequence (the cloud engine's principal variation),
// played out on a clone so the live game is untouched.
function uciLineToSAN(state, uciMoves, maxPlies) {
  const sans = [];
  let cur = cloneState(state);
  for (const uci of (uciMoves || []).slice(0, maxPlies || 8)) {
    if (!uci || uci.length < 4) break;
    const from = { r: 8 - parseInt(uci[1], 10), c: uci.charCodeAt(0) - 97 };
    const to = { r: 8 - parseInt(uci[3], 10), c: uci.charCodeAt(2) - 97 };
    const promo = uci[4] ? uci[4].toLowerCase() : null;
    const chosen = generateLegalMoves(cur, cur.turn).find(m =>
      m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c &&
      (m.promotion || null) === promo);
    if (!chosen) break;
    const after = cloneState(cur);
    const applied = cloneMove(chosen);
    applyMove(after, applied);
    sans.push(toSAN(cur, applied, after));
    cur = after;
    if (gameStatus(cur).over) break;
  }
  return sans;
}

/* ---- Cheese Guide arrow geometry (pure, DOM-free) ----
   Turns a from->to segment in SVG units (1 square = 100 units) into the
   shaft path and arrowhead path the UI draws. Replaces the old SVG-marker
   model, whose head scaled with stroke width and always landed dead-centre
   on the destination piece. The model here:
   - the tip stops short of the destination centre, so the head points at
     the piece without swallowing it;
   - the head is a computed triangle aligned with the shaft's end tangent,
     sized from the move length (short one-step moves get a smaller head
     than a cross-board queen move);
   - knight moves arc on a quadratic curve, with the tip taken ON the curve
     and the head aligned to the curve tangent there. */
function guideArrowGeometry(x1, y1, x2, y2, isKnight) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const headLen = Math.max(26, Math.min(40, len * 0.32));
  const headHalf = headLen * 0.46;
  let shaftD, tipX, tipY, tanX, tanY;
  // The shaft ends halfway back through the head triangle, so its round
  // line-cap stays hidden under the head and can never poke past the point.
  if (isKnight) {
    const bend = len * 0.30;
    const cx = (x1 + x2) / 2 - uy * bend;
    const cy = (y1 + y2) / 2 + ux * bend;
    const t = 0.85, mt = 1 - t;
    tipX = mt * mt * x1 + 2 * mt * t * cx + t * t * x2;
    tipY = mt * mt * y1 + 2 * mt * t * cy + t * t * y2;
    tanX = 2 * mt * (cx - x1) + 2 * t * (x2 - cx);
    tanY = 2 * mt * (cy - y1) + 2 * t * (y2 - cy);
    const tl = Math.hypot(tanX, tanY) || 1;
    tanX /= tl; tanY /= tl;
    shaftD = 'M ' + fmt(x1) + ' ' + fmt(y1) + ' Q ' + fmt(cx) + ' ' + fmt(cy) + ' ' + fmt(tipX - tanX * headLen * 0.5) + ' ' + fmt(tipY - tanY * headLen * 0.5);
  } else {
    const inset = Math.min(24, len * 0.24);
    tipX = x2 - ux * inset;
    tipY = y2 - uy * inset;
    tanX = ux; tanY = uy;
    shaftD = 'M ' + fmt(x1) + ' ' + fmt(y1) + ' L ' + fmt(tipX - tanX * headLen * 0.5) + ' ' + fmt(tipY - tanY * headLen * 0.5);
  }
  const px = -tanY, py = tanX; // perpendicular to the end tangent
  const bx = tipX - tanX * headLen, by = tipY - tanY * headLen;
  const headD = 'M ' + fmt(tipX) + ' ' + fmt(tipY) +
    ' L ' + fmt(bx + px * headHalf) + ' ' + fmt(by + py * headHalf) +
    ' L ' + fmt(bx - px * headHalf) + ' ' + fmt(by - py * headHalf) + ' Z';
  const shaftWidth = len <= 110 ? 13 : 15;
  return {
    shaftD, headD,
    tip: { x: tipX, y: tipY }, tangent: { x: tanX, y: tanY },
    headLen, shaftWidth, underWidth: shaftWidth + 7
  };
  function fmt(n) { return String(Math.round(n * 10) / 10); }
}

// Iterative deepening with a wall-clock budget: searches depth 2, 3, 4, ...
// (previous best move first, which also sharpens alpha-beta pruning, and
// the transposition table makes each re-search cheap) and keeps the result
// of the last depth that finished within the budget. A depth that runs over
// time is abandoned mid-search and discarded, never half-applied.
function findBestMoveWithInfo(inputState, opts) {
  const maxDepth = (opts && opts.maxDepth) || 6;
  const timeLimitMs = (opts && opts.timeLimitMs) || 400;
  const startDepth = (opts && opts.startDepth) || 2;
  resetSearchHeuristics();
  searchNodes = 0;
  const state = cloneState(inputState); // search mutates in place (make/unmake); keep the game untouched
  const moves = orderMoves(state, generateLegalMoves(state, state.turn));
  if (moves.length === 0) return { move: null, score: evaluate(state), depth: 0, nodes: 0, pv: [] };
  if (moves.length === 1) {
    const next = cloneState(state);
    applyMove(next, cloneMove(moves[0]));
    return { move: moves[0], score: search(next, 0, -Infinity, Infinity, 1), depth: 0, nodes: searchNodes, pv: [] };
  }
  let bestMove = moves[0];
  let bestScore = evaluate(state);
  let completedDepth = 0;
  let ordered = moves;
  const deadline = Date.now() + timeLimitMs;
  searchDeadline = deadline;
  searchNodeCount = 0;
  try {
    for (let depth = startDepth; depth <= maxDepth; depth++) {
      const iterStart = Date.now();
      const root = searchRootMoves(state, depth, ordered);
      const iterMs = Date.now() - iterStart;
      bestScore = root.bestScore;
      bestMove = root.bestMoves[Math.floor(Math.random() * root.bestMoves.length)];
      ordered = [bestMove, ...moves.filter(m => m !== bestMove)];
      completedDepth = depth;
      if (Math.abs(bestScore) >= MATE_SCORE - 1000) break; // forced mate: deeper search adds nothing
      if (Date.now() >= deadline) break;
      // Predictive stop: the next depth typically costs ~5x this one. If it
      // cannot finish inside the budget it would be discarded anyway, so
      // keep the completed result now instead of freezing until the deadline.
      if (depth < maxDepth && Date.now() + iterMs * 5 > deadline) break;
    }
  } catch (e) {
    if (e !== SEARCH_TIMEOUT) throw e; // keep bestMove from the last completed depth
  } finally {
    searchDeadline = null;
  }
  return { move: bestMove, score: bestScore, depth: completedDepth, nodes: searchNodes, pv: extractPV(state, bestMove, 8) };
}

function findBestMoveIterative(state, opts) {
  const info = findBestMoveWithInfo(state, opts);
  return info ? info.move : null;
}

function perft(state, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const m of generateLegalMoves(state, state.turn)) {
    const next = cloneState(state);
    applyMove(next, cloneMove(m));
    nodes += perft(next, depth - 1);
  }
  return nodes;
}

/* ============================================================
   UI (browser only)
   ============================================================ */
if (typeof document !== 'undefined') {
  const boardEl = document.getElementById('board');
  const statusEl = document.getElementById('status');
  const moveListEl = document.getElementById('move-list');
  const resultEl = document.getElementById('result');
  const modeEl = document.getElementById('mode');
  const difficultyEl = document.getElementById('difficulty');
  const difficultyField = document.getElementById('difficulty-field');
  const playerColorEl = document.getElementById('player-color');
  const topLabel = document.getElementById('top-label');
  const bottomLabel = document.getElementById('bottom-label');
  const topCaptured = document.getElementById('top-captured');
  const bottomCaptured = document.getElementById('bottom-captured');
  const topMaterial = document.getElementById('top-material');
  const bottomMaterial = document.getElementById('bottom-material');
  const promoModal = document.getElementById('promo-modal');
  const promoChoices = document.getElementById('promo-choices');
  const soundEl = document.getElementById('sound');
  const boardWrapEl = document.querySelector('.board-wrap');
  const checkmateOverlay = document.getElementById('checkmate-overlay');
  const checkmateIcon = document.getElementById('checkmate-icon');
  const checkmateSub = document.getElementById('checkmate-sub');
  const confettiLayer = document.getElementById('confetti-layer');
  const modToggleEl = document.getElementById('mod-toggle');
  const modPanelEl = document.getElementById('mod-panel');
  const modPaletteEl = document.getElementById('mod-palette');
  const modToolPieceBtn = document.getElementById('mod-tool-piece');
  const modToolBlockBtn = document.getElementById('mod-tool-block');
  const modBlockHelpEl = document.getElementById('mod-block-help');
  const modTurnEl = document.getElementById('mod-turn');
  const modMsgEl = document.getElementById('mod-msg');
  const modContinueEl = document.getElementById('mod-continue');
  const newGameBtn = document.getElementById('new-game');
  const undoBtn = document.getElementById('undo');
  const playerColorFieldEl = document.getElementById('player-color-field');
  const whiteBotFieldEl = document.getElementById('white-bot-field');
  const blackBotFieldEl = document.getElementById('black-bot-field');
  const whiteBotEl = document.getElementById('white-bot-elo');
  const blackBotEl = document.getElementById('black-bot-elo');
  const botWatchControlsEl = document.getElementById('bot-watch-controls');
  const botPauseBtn = document.getElementById('bot-pause');
  const botSpeedEl = document.getElementById('bot-speed');
  const onlinePanelEl = document.getElementById('online-panel');
  const onlineStatusEl = document.getElementById('online-status');
  const onlinePlayBtn = document.getElementById('online-play');
  const onlineCancelBtn = document.getElementById('online-cancel');
  const onlineLeaveBtn = document.getElementById('online-leave');
  const cheeseGuideBtn = document.getElementById('cheese-guide-toggle');
  const cheeseGuideSvg = document.getElementById('cheese-guide-arrow');
  const cheeseGuidePath = document.getElementById('cheese-guide-path');
  const cheeseGuidePathUnder = document.getElementById('cheese-guide-path-under');
  const cheeseGuideHead = document.getElementById('cheese-guide-head');
  const cheeseGuideFromCircle = document.getElementById('cheese-guide-from');
  const feedbackToggleEl = document.getElementById('feedback-toggle');
  const feedbackPanelEl = document.getElementById('feedback-panel');
  const feedbackFormEl = document.getElementById('feedback-form');
  const feedbackTypeEl = document.getElementById('feedback-type');
  const feedbackNameEl = document.getElementById('feedback-name');
  const feedbackRatingEl = document.getElementById('feedback-rating');
  const feedbackRatingFieldEl = document.getElementById('feedback-rating-field');
  const feedbackMessageEl = document.getElementById('feedback-message');
  const feedbackMessageLabelEl = document.getElementById('feedback-message-label');
  const feedbackMsgEl = document.getElementById('feedback-msg');
  const feedbackListEl = document.getElementById('feedback-list');
  const feedbackNoteEl = document.getElementById('feedback-note');
  const colorModeToggleEl = document.getElementById('color-mode-toggle');
  const settingsToggleEl = document.getElementById('settings-toggle');
  const settingsPanelEl = document.getElementById('settings-panel');
  const settingCheeseGuideEl = document.getElementById('setting-cheese-guide');
  const settingCoordinatesEl = document.getElementById('setting-coordinates');
  const settingAnimationsEl = document.getElementById('setting-animations');
  const settingPremoveEl = document.getElementById('setting-premove');
  const settingBackgroundEl = document.getElementById('setting-background');
  const settingBoardThemeEl = document.getElementById('setting-board-theme');
  const settingPieceSizeEl = document.getElementById('setting-piece-size');
  const settingsResetBtn = document.getElementById('settings-reset');
  const settingsMsgEl = document.getElementById('settings-msg');
  const settingsCloseBtn = document.getElementById('settings-close');
  const settingsDoneBtn = document.getElementById('settings-done');
  const reviewToggleBtn = document.getElementById('review-toggle');
  const reviewPanelEl = document.getElementById('review-panel');
  const reviewSummaryEl = document.getElementById('review-summary');
  const reviewProgressEl = document.getElementById('review-progress');
  const reviewListEl = document.getElementById('review-list');
  const reviewCloseBtn = document.getElementById('review-close');
  const reviewEvalWhiteEl = document.getElementById('review-eval-white');
  const reviewEvalWhiteLabelEl = document.getElementById('review-eval-white-label');
  const reviewEvalBlackLabelEl = document.getElementById('review-eval-black-label');
  const reviewEvalScoreEl = document.getElementById('review-eval-score');
  const reviewExplainEl = document.getElementById('review-explain');
  const reviewFirstBtn = document.getElementById('review-first');
  const reviewPrevBtn = document.getElementById('review-prev');
  const reviewNextBtn = document.getElementById('review-next');
  const reviewLastBtn = document.getElementById('review-last');

  // Persisted preferences (Settings panel; same localStorage pattern as the
  // board theme / background / Cheese Guide choices further below).
  function loadSetting(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function saveSetting(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }
  soundEl.checked = loadSetting('cheesy-sound', '1') !== '0';

  // Board color themes, chosen in Settings (choice persisted).
  const BOARD_THEMES = [
    { id: 'normal', label: 'Normal' },
    { id: 'bw', label: 'Black & White' },
    { id: 'yellow', label: 'Yellow Light' },
    { id: 'cyan', label: 'Cyan / White / Blue' }
  ];
  let boardThemeIdx = 0;
  try {
    const saved = localStorage.getItem('cheesy-board-theme');
    const found = BOARD_THEMES.findIndex(t => t.id === saved);
    if (found >= 0) boardThemeIdx = found;
  } catch (e) { /* storage unavailable (e.g. some file:// setups) */ }

  function applyBoardTheme() {
    const theme = BOARD_THEMES[boardThemeIdx];
    document.body.dataset.boardTheme = theme.id;
    if (settingBoardThemeEl) settingBoardThemeEl.value = theme.id; // Settings select is the board-color control
    try { localStorage.setItem('cheesy-board-theme', theme.id); } catch (e) { /* ignore */ }
  }
  applyBoardTheme();

  // Light/dark background, toggled by the top-right button (choice persisted,
  // like the board theme above).
  let colorMode = 'dark';
  try {
    if (localStorage.getItem('cheesy-color-mode') === 'light') colorMode = 'light';
  } catch (e) { /* storage unavailable (e.g. some file:// setups) */ }

  function applyColorMode() {
    document.body.dataset.colorMode = colorMode;
    const light = colorMode === 'light';
    colorModeToggleEl.textContent = light ? '☀️ Light' : '🌙 Dark';
    colorModeToggleEl.setAttribute('aria-pressed', light ? 'true' : 'false');
    colorModeToggleEl.title = 'Background: ' + (light ? 'Light' : 'Dark') + ' — click to switch to ' + (light ? 'Dark' : 'Light');
    if (settingBackgroundEl) settingBackgroundEl.value = colorMode; // keep Settings in sync
    try { localStorage.setItem('cheesy-color-mode', colorMode); } catch (e) { /* ignore */ }
  }
  colorModeToggleEl.addEventListener('click', () => {
    colorMode = colorMode === 'light' ? 'dark' : 'light';
    applyColorMode();
  });
  applyColorMode();

  let state = createInitialState();
  let history = [];            // { prevState, prevLastMove, san, capturedPiece, mover }
  let capturedBy = { w: [], b: [] };
  let selected = null;         // { r, c }
  let selectedMoves = [];
  let dragState = null;        // active pointer drag, see the drag & drop section below
  let suppressClickAfterDrag = false; // swallow the click that follows a real drag-drop
  let suppressSlideAnim = false;      // a dragged piece already followed the pointer; don't slide it again
  let lastMove = null;         // { from, to }
  let orientation = 'w';
  let gameOver = false;
  let pendingPromo = null;     // { from, to, color }
  let aiToken = 0;             // cancels pending AI timers on reset/undo
  let botPaused = false;       // Bot vs Bot spectator mode: pause the game
  let mateAnimPlayed = false;  // confetti/overlay fire once per checkmate
  let confettiTimer = null;
  let moveAnimating = false;   // board input is locked while a piece slides
  let moveAnimToken = 0;       // invalidates stale animation finish timers
  let modMode = false;
  // Elo bot ladder: search depth + how often/how badly each bot blunders.
  const ELO_BOTS = {
    '600':  { depth: 1, chance: 0.65, window: 2000 },
    '1000': { depth: 1, chance: 0.30, window: 250 },
    '1400': { depth: 2, chance: 0.15, window: 90 },
    '1800': { depth: 3, chance: 0.10, window: 40 },
    '2200': { depth: 3, chance: 0, window: 0 }
  };
  let onlineSock = null;
  let onlineColor = null;      // 'w' or 'b' once a match is found
  let onlineQueueing = false;  // true while searching for an opponent
  let onlineConnected = false; // true only while a matched game is live
  let receivingRemote = false; // suppresses re-broadcasting a received move
  let pendingOnlineAction = null;
  let cheeseGuideOn = false;
  try { cheeseGuideOn = (localStorage.getItem('cheesy-cheese-guide') || localStorage.getItem('cheesy-guide')) === '1'; } catch (e) { /* ignore */ }
  let cheeseGuideToken = 0; // invalidates stale async Stockfish requests
  // Settings-panel preferences (persisted; defaults match the pre-Settings UI)
  let pieceSize = loadSetting('cheesy-piece-size', 'normal');
  if (pieceSize !== 'small' && pieceSize !== 'normal' && pieceSize !== 'large') pieceSize = 'normal';
  let showCoordinates = loadSetting('cheesy-coordinates', '1') !== '0';
  let moveAnimationsOn = loadSetting('cheesy-animations', '1') !== '0';
  let premovesOn = loadSetting('cheesy-premove', '1') !== '0'; // Settings: Allow premoves (default on)
  let premove = null;              // queued move { from, to, promotion, color } for the local player
  // Post-game review state (preview swaps the live game out temporarily)
  let reviewing = false;
  let reviewLive = null;           // { state, lastMove, capturedBy, selected, selectedMoves, gameOver }
  let reviewPositions = [];
  let reviewCaptured = [];
  let reviewLastMoves = [];
  let reviewEntries = null;        // classified moves for the current game, or null if not computed
  let reviewToken = 0;             // invalidates stale async review runs
  let reviewCursor = -1;           // index into reviewEntries, or -1 for the final/live position
  let reviewHighlight = null;      // engine-best move of the previewed ply { from, to, san }
  let selectedWasPremove = false;  // current selection was made during the opponent's turn

  function applyPieceSize() {
    document.body.dataset.pieceSize = pieceSize;
    settingPieceSizeEl.value = pieceSize;
    saveSetting('cheesy-piece-size', pieceSize);
  }
  function applyCoordinates() {
    document.body.dataset.coordinates = showCoordinates ? 'on' : 'off';
    settingCoordinatesEl.checked = showCoordinates;
    saveSetting('cheesy-coordinates', showCoordinates ? '1' : '0');
  }
  function applyMoveAnimations() {
    settingAnimationsEl.checked = moveAnimationsOn;
    saveSetting('cheesy-animations', moveAnimationsOn ? '1' : '0');
  }
  function applyPremoves() {
    settingPremoveEl.checked = premovesOn;
    saveSetting('cheesy-premove', premovesOn ? '1' : '0');
  }
  applyPieceSize();
  applyCoordinates();
  applyMoveAnimations();
  applyPremoves();
  let modTool = { kind: 'place', type: 'q', color: 'w' };
  let modActiveTool = 'piece'; // 'piece' (palette) or 'block' (add/remove squares)
  let modSnapshot = null;      // pre-edit { state, lastMove, capturedBy } for Cancel/Undo

  let audioCtx = null;
  function playSound(kind) {
    if (!soundEl.checked) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const t = audioCtx.currentTime;
      const tone = (freq, start, dur) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.12, t + start);
        gain.gain.exponentialRampToValueAtTime(0.001, t + start + dur);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t + start);
        osc.stop(t + start + dur);
      };
      if (kind === 'capture') { tone(420, 0, 0.08); tone(260, 0.07, 0.12); }
      else if (kind === 'check') { tone(880, 0, 0.1); tone(880, 0.14, 0.16); }
      else if (kind === 'castle') { tone(520, 0, 0.08); tone(660, 0.09, 0.12); }
      else if (kind === 'explosion') { tone(110, 0, 0.22); tone(65, 0.04, 0.3); tone(180, 0.02, 0.1); }
      else if (kind === 'end') { tone(660, 0, 0.12); tone(440, 0.14, 0.2); }
      else tone(600, 0, 0.07);
    } catch (e) { /* sound is best-effort */ }
  }

  // The Jester has no Unicode chess glyph, so it is drawn as a little chess
  // piece: pawn-shaped body and base (white/black fill like the other pieces)
  // topped with a three-point jester hat with gold bells.
  function jesterSVG(color) {
    const fill = color === 'w' ? '#f5f0e1' : '#232323';
    const detail = color === 'w' ? '#151515' : '#f5f0e1';
    return '<svg class="jester-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<path d="M16 30.5h16l2.8 9.5c.4 1.4-.6 2.8-2 2.8H15.2c-1.4 0-2.4-1.4-2-2.8z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="11" y="42" width="26" height="3.6" rx="1.6" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<path d="M16.5 34.5 L20 37.5 L24 34.5 L28 37.5 L31.5 34.5" fill="none" stroke="' + detail + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="24" cy="23" r="8" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<circle cx="21" cy="24" r="1.3" fill="' + detail + '"/>' +
      '<circle cx="27" cy="24" r="1.3" fill="' + detail + '"/>' +
      '<path d="M20.5 27.5 Q24 30.5 27.5 27.5" fill="none" stroke="' + detail + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M24 4 C26 8 28.5 10.2 31.5 10.8 C34 8.2 38 6.2 41 6 C40 11.2 37 15.2 33 17.2 L15 17.2 C11 15.2 8 11.2 7 6 C10 6.2 14 8.2 16.5 10.8 C19.5 10.2 22 8 24 4 Z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<circle cx="24" cy="4" r="2.9" fill="#e8b64c" stroke="#0d0d0d" stroke-width="1.1"/>' +
      '<circle cx="7" cy="6" r="2.9" fill="#e8b64c" stroke="#0d0d0d" stroke-width="1.1"/>' +
      '<circle cx="41" cy="6" r="2.9" fill="#e8b64c" stroke="#0d0d0d" stroke-width="1.1"/>' +
      '</svg>';
  }

  // Cheese: a yellow wedge with holes on a chess-piece base (base fill shows
  // the color, like the other pieces).
  function cheeseSVG(color) {
    const fill = color === 'w' ? '#f5f0e1' : '#232323';
    return '<svg class="cheese-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<path d="M16 31h16l2.8 9.5c.4 1.4-.6 2.8-2 2.8H15.2c-1.4 0-2.4-1.4-2-2.8z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="11" y="42.5" width="26" height="3.4" rx="1.6" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<path d="M7 31.5 L41 31.5 L41 11.5 C41 11.5 24 20.5 7 31.5 Z" fill="#f7c948" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<circle cx="32.5" cy="24" r="3.1" fill="#d99a16" stroke="#0d0d0d" stroke-width="1"/>' +
      '<circle cx="23.5" cy="27.5" r="2.3" fill="#d99a16" stroke="#0d0d0d" stroke-width="1"/>' +
      '<circle cx="36.5" cy="28.5" r="1.8" fill="#d99a16" stroke="#0d0d0d" stroke-width="1"/>' +
      '</svg>';
  }

  // Miner (Mod only): chess-piece base (fill shows the color) wearing an
  // orange hard hat with a lamp, pickaxe raised behind the helmet.
  function minerSVG(color) {
    const fill = color === 'w' ? '#f5f0e1' : '#232323';
    return '<svg class="miner-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<path d="M33 6 Q41 10 41 18" fill="none" stroke="#9aa3ad" stroke-width="3.2" stroke-linecap="round"/>' +
      '<line x1="33.5" y1="6.5" x2="25" y2="27" stroke="#8a5a2b" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M16 29.5h16l2.8 9.5c.4 1.4-.6 2.8-2 2.8H15.2c-1.4 0-2.4-1.4-2-2.8z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="11" y="42" width="26" height="3.2" rx="1.6" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<path d="M14 27 a10.5 10.5 0 0 1 20 0 Z" fill="#f2a541" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="10.5" y="26.5" width="27" height="3.2" rx="1.6" fill="#d97b26" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<circle cx="24" cy="19.5" r="3" fill="#ffd54f" stroke="#0d0d0d" stroke-width="1.4"/>' +
      '</svg>';
  }

  // Cat (Mod only): a cat head with pointed ears on a chess-piece base
  // (base/head fill shows the color, like the other fairy pieces).
  function catSVG(color) {
    const fill = color === 'w' ? '#f5f0e1' : '#232323';
    const detail = color === 'w' ? '#151515' : '#f5f0e1';
    return '<svg class="cat-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<path d="M16 31h16l2.8 9.5c.4 1.4-.6 2.8-2 2.8H15.2c-1.4 0-2.4-1.4-2-2.8z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="11" y="42" width="26" height="3.6" rx="1.6" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<rect x="20" y="26" width="8" height="6" fill="' + fill + '"/>' +
      '<path d="M14.5 15 L15.5 4.5 L22.5 10 Z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M33.5 15 L32.5 4.5 L25.5 10 Z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<path d="M16.8 12.5 L17.4 7.5 L20.5 10.5 Z" fill="#e77a9b"/>' +
      '<path d="M31.2 12.5 L30.6 7.5 L27.5 10.5 Z" fill="#e77a9b"/>' +
      '<circle cx="24" cy="19" r="10" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<circle cx="20.3" cy="18.5" r="1.5" fill="' + detail + '"/>' +
      '<circle cx="27.7" cy="18.5" r="1.5" fill="' + detail + '"/>' +
      '<path d="M22.6 21.8 L25.4 21.8 L24 23.6 Z" fill="#e77a9b" stroke="#0d0d0d" stroke-width="0.8" stroke-linejoin="round"/>' +
      '<path d="M24 23.6 Q24 25.4 21.8 25.6 M24 23.6 Q24 25.4 26.2 25.6" fill="none" stroke="' + detail + '" stroke-width="1.3" stroke-linecap="round"/>' +
      '<path d="M15 21 L8.5 19.5 M15.5 24 L9.5 24.5 M33 21 L39.5 19.5 M32.5 24 L38.5 24.5" stroke="' + detail + '" stroke-width="1.2" stroke-linecap="round"/>' +
      '</svg>';
  }

  // Soldier (Mod only): chess-piece base (fill shows the color) topped with
  // an olive steel helmet and a gold star badge.
  function soldierSVG(color) {
    const fill = color === 'w' ? '#f5f0e1' : '#232323';
    return '<svg class="soldier-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<path d="M16 31h16l2.8 9.5c.4 1.4-.6 2.8-2 2.8H15.2c-1.4 0-2.4-1.4-2-2.8z" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="11" y="42" width="26" height="3.6" rx="1.6" fill="' + fill + '" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<rect x="20" y="26" width="8" height="6" fill="' + fill + '"/>' +
      '<path d="M13 27 a11.5 11.5 0 0 1 22 0 Z" fill="#6b7c4a" stroke="#0d0d0d" stroke-width="1.8" stroke-linejoin="round"/>' +
      '<rect x="9.5" y="26.5" width="29" height="3.4" rx="1.7" fill="#4f5d36" stroke="#0d0d0d" stroke-width="1.8"/>' +
      '<path d="M24 16 L25.1 18.6 L27.9 18.8 L25.7 20.8 L26.4 23.6 L24 22 L21.6 23.6 L22.3 20.8 L20.1 18.8 L22.9 18.6 Z" fill="#e8b64c" stroke="#0d0d0d" stroke-width="1.1" stroke-linejoin="round"/>' +
      '</svg>';
  }

  function pieceIconHTML(type, color) {
    if (type === 'j') return jesterSVG(color);
    if (type === 'c') return cheeseSVG(color);
    if (type === 'm') return minerSVG(color);
    if (type === 't') return catSVG(color);
    if (type === 's') return soldierSVG(color);
    // Standard pieces: cburnett SVG set downloaded from the Lichess (lila)
    // repository / Wikimedia Commons — see pieces/ATTRIBUTION.txt.
    return '<img class="chess-piece-img" src="pieces/cburnett/' + color + type.toUpperCase() + '.svg" alt="" draggable="false">';
  }

  const isAiMode = () => modeEl.value === 'ai';
  const isBotVsBot = () => modeEl.value === 'botvsbot';
  const humanColor = () => playerColorEl.value;
  const isHumanTurn = () =>
    !gameOver && !isBotVsBot() && (!isAiMode() || state.turn === humanColor()) && !pendingPromo;

  // Which bot (if any) should play `color` right now: in Vs Computer only the
  // side opposite the human; in Bot vs Bot both sides, with an Elo choice per
  // side. Changing an Elo selector takes effect from that side's next move.
  function botEloFor(color) {
    if (isBotVsBot()) return color === 'w' ? whiteBotEl.value : blackBotEl.value;
    return difficultyEl.value;
  }
  function botConfigFor(color) {
    if (isBotVsBot()) return ELO_BOTS[botEloFor(color)] || ELO_BOTS['1400'];
    if (isAiMode() && color !== humanColor()) return ELO_BOTS[difficultyEl.value] || ELO_BOTS['1400'];
    return null;
  }
  function botStatusText() {
    if (isBotVsBot()) {
      const side = state.turn === 'w' ? 'White' : 'Black';
      return botPaused ? '⏸ Paused — ' + side + ' bot to move'
        : side + ' bot (' + botEloFor(state.turn) + ' Elo) is thinking…';
    }
    return 'Computer is thinking…';
  }
  function updateBotPauseButton() {
    botPauseBtn.textContent = botPaused ? '▶ Resume' : '⏸ Pause';
    botPauseBtn.setAttribute('aria-pressed', String(botPaused));
  }

  function render() {
    boardEl.innerHTML = '';
    const boardRows = state.board.length, boardCols = state.board[0].length;
    // In Block Tool editing, one extra fringe row/column of "+" cells rings
    // the board so new squares can be added just outside it.
    const showFringe = modMode && modActiveTool === 'block';
    const rows = [], cols = [];
    for (let r = showFringe ? -1 : 0; r <= (showFringe ? boardRows : boardRows - 1); r++) rows.push(r);
    for (let c = showFringe ? -1 : 0; c <= (showFringe ? boardCols : boardCols - 1); c++) cols.push(c);
    if (orientation === 'b') { rows.reverse(); cols.reverse(); }
    boardEl.style.gridTemplateColumns = 'repeat(' + cols.length + ', 1fr)';
    boardEl.style.gridTemplateRows = 'repeat(' + rows.length + ', 1fr)';
    boardWrapEl.style.aspectRatio = boardCols + ' / ' + boardRows;
    const turnKing = kingPosition(state, state.turn);
    const turnInCheck = isInCheck(state, state.turn);
    // Side to move is checkmated if in check with no legal moves — drives the
    // board shake, the fallen king, and the pulsing square (see style.css).
    const mateLoser = (!modMode && turnInCheck && generateLegalMoves(state, state.turn).length === 0)
      ? state.turn : null;
    boardWrapEl.classList.toggle('is-checkmate', !!mateLoser);
    // Drawn game (stalemate / fifty-move / threefold / insufficient material):
    // both kings bow and the board glows softly (see style.css).
    const endState = !modMode && !mateLoser ? gameStatus(state) : null;
    const drawn = !!(endState && endState.over && endState.reason !== 'checkmate');
    boardWrapEl.classList.toggle('is-draw', drawn);
    boardWrapEl.classList.toggle('mod-active', modMode);
    boardWrapEl.classList.toggle('block-active', showFringe);

    rows.forEach((r, dispR) => {
      cols.forEach((c, dispC) => {
        const sq = document.createElement('div');
        sq.className = 'square ' + (((r + c) % 2 === 0) ? 'light' : 'dark');
        sq.dataset.r = r;
        sq.dataset.c = c;

        if (r < 0 || c < 0 || r >= boardRows || c >= boardCols) {
          // Fringe cell (Block Tool only): click to add a square here.
          sq.classList.add('adder');
          sq.title = 'Add a square here';
          const plus = document.createElement('span');
          plus.className = 'adder-plus';
          plus.textContent = '+';
          sq.appendChild(plus);
          boardEl.appendChild(sq);
          return;
        }
        if (isBlockedIn(state.blocked, r, c)) {
          sq.classList.remove('light', 'dark');
          sq.classList.add('blocked');
          if (showFringe) sq.title = 'Removed square — click to add it back';
          boardEl.appendChild(sq);
          return;
        }

        if (lastMove && ((lastMove.from.r === r && lastMove.from.c === c) ||
                         (lastMove.to.r === r && lastMove.to.c === c))) {
          sq.classList.add('last-move');
        }
        if (selected && selected.r === r && selected.c === c) sq.classList.add('selected');
        if (premove) {
          if (premove.from.r === r && premove.from.c === c) sq.classList.add('premove-from');
          if (premove.to.r === r && premove.to.c === c) sq.classList.add('premove-to');
        }
        if (reviewing && reviewHighlight) {
          if (reviewHighlight.from.r === r && reviewHighlight.from.c === c) sq.classList.add('review-best-from');
          if (reviewHighlight.to.r === r && reviewHighlight.to.c === c) {
            sq.classList.add('review-best-to');
            if (reviewHighlight.san) sq.title = 'Engine best: ' + reviewHighlight.san;
          }
        }
        if (turnInCheck && turnKing && turnKing.r === r && turnKing.c === c) {
          sq.classList.add('in-check');
        }
        if (mateLoser && turnKing && turnKing.r === r && turnKing.c === c) {
          sq.classList.add('checkmated');
        }

        const piece = state.board[r][c];
        if (piece) {
          const span = document.createElement('span');
          span.className = 'piece ' + piece.color;
          if (piece.type === 'j') span.classList.add('jester-piece');
          if (piece.type === 'c') span.classList.add('cheese-piece');
          if (piece.type === 'm') span.classList.add('miner-piece');
          if (piece.type === 't') span.classList.add('cat-piece');
          if (piece.type === 's') span.classList.add('soldier-piece');
          span.innerHTML = pieceIconHTML(piece.type, piece.color);
          if (mateLoser && piece.type === 'k' && piece.color === mateLoser) {
            span.classList.add('king-fall');
          } else if (drawn && moveAnimationsOn && piece.type === 'k') {
            span.classList.add('king-bow');
          } else if (mateLoser && lastMove && lastMove.to.r === r && lastMove.to.c === c) {
            span.classList.add('mate-piece');
          }
          sq.appendChild(span);
          const selectable = isBotVsBot()
            ? false // spectators watch; neither side is theirs to move
            : premoveActiveTurn()
              ? (piece.color === localHumanColor() && !gameOver) // own pieces during a premove turn
              : isAiMode()
                ? (piece.color === humanColor() && state.turn === humanColor() && !gameOver)
                : (piece.color === state.turn && !gameOver);
          if (selectable) sq.classList.add('own');
        }

        // Legal-move hints for the selected piece
        const hintMoves = selectedMoves.filter(m => m.to.r === r && m.to.c === c);
        if (hintMoves.length > 0) {
          const isCaptureHint = hintMoves.some(m => m.isEnPassant || state.board[r][c]);
          if (isCaptureHint) sq.classList.add('hint-capture');
          else {
            const dot = document.createElement('span');
            dot.className = 'hint';
            sq.appendChild(dot);
          }
        }

        if (c === (orientation === 'w' ? 0 : boardCols - 1)) {
          const coord = document.createElement('span');
          coord.className = 'coord rank';
          coord.textContent = boardRows - r;
          sq.appendChild(coord);
        }
        if (r === (orientation === 'w' ? boardRows - 1 : 0)) {
          const coord = document.createElement('span');
          coord.className = 'coord file';
          coord.textContent = FILES[c];
          sq.appendChild(coord);
        }

        boardEl.appendChild(sq);
      });
    });

    renderPlayerBars();
    renderMoveList();
  }

  function renderPlayerBars() {
    const topColor = orientation === 'w' ? 'b' : 'w';
    const bottomColor = opponent(topColor);
    const labelFor = (color) => {
      let name = pieceIconHTML('p', color) + (color === 'w' ? ' White' : ' Black');
      if (modeEl.value === 'online' && onlineColor) name += color === onlineColor ? ' (You)' : ' (Opponent)';
      else if (isBotVsBot()) name += ' 🤖 ' + botEloFor(color) + ' Elo';
      else if (isAiMode()) name += color === humanColor() ? ' (You)' : ' (Computer)';
      if (state.turn === color && !gameOver) name += ' ● to move';
      return name;
    };
    topLabel.innerHTML = labelFor(topColor);
    bottomLabel.innerHTML = labelFor(bottomColor);

    const glyphsFor = (capturer) => {
      return capturedBy[capturer]
        .slice()
        .sort((a, b) => VALUES[b.type] - VALUES[a.type])
        .map(p => '<span class="' + (p.color === 'w' ? 'cap-w' : 'cap-b') + '">' +
                  pieceIconHTML(p.type, p.color) + '</span>')
        .join('');
    };
    topCaptured.innerHTML = glyphsFor(topColor);
    bottomCaptured.innerHTML = glyphsFor(bottomColor);

    const material = (color) => {
      let score = 0;
      for (let r = 0; r < state.board.length; r++) for (let c = 0; c < state.board[r].length; c++) {
        const p = state.board[r][c];
        if (p && p.type !== 'k') score += p.color === 'w' ? VALUES[p.type] : -VALUES[p.type];
      }
      return (color === 'w' ? score : -score) / 100;
    };
    const topMat = material(topColor), bottomMat = material(bottomColor);
    topMaterial.textContent = topMat > 0 ? '+' + topMat : '';
    bottomMaterial.textContent = bottomMat > 0 ? '+' + bottomMat : '';
  }

  function renderMoveList() {
    const sans = history.map(h => h.san);
    if (sans.length === 0) {
      moveListEl.innerHTML = '<li class="empty">No moves yet — White begins.</li>';
      return;
    }
    moveListEl.innerHTML = '';
    for (let i = 0; i < sans.length; i += 2) {
      const li = document.createElement('li');
      li.textContent = (i / 2 + 1) + '. ' + sans[i] + (sans[i + 1] ? '  ' + sans[i + 1] : '');
      moveListEl.appendChild(li);
    }
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function launchConfetti() {
    confettiLayer.innerHTML = '';
    const colors = ['#e8b64c', '#f2ede4', '#8bc34a', '#e53935', '#b58863', '#64b5f6'];
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    for (let i = 0; i < 70; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.left = (Math.random() * 100).toFixed(1) + '%';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.borderRadius = Math.random() < 0.5 ? '50%' : '2px';
      piece.style.width = (6 + Math.random() * 6).toFixed(0) + 'px';
      piece.style.height = (9 + Math.random() * 8).toFixed(0) + 'px';
      piece.style.animationDuration = (2.3 + Math.random() * 1.5).toFixed(2) + 's';
      piece.style.animationDelay = (Math.random() * 0.6).toFixed(2) + 's';
      piece.style.setProperty('--drift', (Math.random() * 120 - 60).toFixed(0) + 'px');
      piece.style.setProperty('--spin', (360 + Math.random() * 720).toFixed(0) + 'deg');
      confettiLayer.appendChild(piece);
    }
    if (confettiTimer) clearTimeout(confettiTimer);
    confettiTimer = setTimeout(() => { confettiLayer.innerHTML = ''; }, 5200);
  }

  function stopCheckmateAnimation() {
    mateAnimPlayed = false;
    checkmateOverlay.hidden = true;
    confettiLayer.innerHTML = '';
    if (confettiTimer) { clearTimeout(confettiTimer); confettiTimer = null; }
    boardWrapEl.classList.remove('is-checkmate');
    boardWrapEl.classList.remove('is-draw');
  }

  /* ---------- Cheese Guide (best-move arrow) ---------- */

  function updateCheeseGuideButton() {
    cheeseGuideBtn.textContent = cheeseGuideOn ? '💡 Cheese Guide: On' : '💡 Cheese Guide: Off';
    cheeseGuideBtn.setAttribute('aria-pressed', String(cheeseGuideOn));
    cheeseGuideBtn.classList.toggle('primary', cheeseGuideOn);
    if (settingCheeseGuideEl) settingCheeseGuideEl.checked = cheeseGuideOn; // keep Settings in sync
  }

  function setCheeseGuide(on) {
    cheeseGuideOn = on;
    saveSetting('cheesy-cheese-guide', on ? '1' : '0');
    updateCheeseGuideButton();
    if (on) refreshCheeseGuide();
    else { cheeseGuideToken++; clearCheeseGuideArrow(); restoreStatusText(); }
  }

  function clearCheeseGuideArrow() {
    // NOTE: toggling a class, not the `hidden` property — on SVG elements
    // setting .hidden=false does not remove the attribute in Chrome, which
    // left the arrow display:none forever.
    cheeseGuideSvg.classList.add('cheese-guide-hidden');
    cheeseGuidePath.setAttribute('d', '');
    cheeseGuidePathUnder.setAttribute('d', '');
    if (cheeseGuideHead) cheeseGuideHead.setAttribute('d', '');
  }

  function drawCheeseGuideArrow(move) {
    const gRows = state.board.length, gCols = state.board[0].length;
    cheeseGuideSvg.setAttribute('viewBox', '0 0 ' + (gCols * 100) + ' ' + (gRows * 100));
    const disp = (r, c) => (orientation === 'w' ? [c, r] : [gCols - 1 - c, gRows - 1 - r]);
    const [fx, fy] = disp(move.from.r, move.from.c);
    const [tx, ty] = disp(move.to.r, move.to.c);
    const x1 = (fx + 0.5) * 100, y1 = (fy + 0.5) * 100;
    const x2 = (tx + 0.5) * 100, y2 = (ty + 0.5) * 100;
    const absDr = Math.abs(move.to.r - move.from.r), absDc = Math.abs(move.to.c - move.from.c);
    const isKnight = (absDr === 2 && absDc === 1) || (absDr === 1 && absDc === 2);
    const g = guideArrowGeometry(x1, y1, x2, y2, isKnight);
    cheeseGuidePathUnder.setAttribute('d', g.shaftD);
    cheeseGuidePathUnder.setAttribute('stroke-width', g.underWidth);
    cheeseGuidePath.setAttribute('d', g.shaftD);
    cheeseGuidePath.setAttribute('stroke-width', g.shaftWidth);
    if (cheeseGuideHead) cheeseGuideHead.setAttribute('d', g.headD);
    cheeseGuideFromCircle.setAttribute('cx', x1);
    cheeseGuideFromCircle.setAttribute('cy', y1);
    cheeseGuideFromCircle.setAttribute('r', Math.max(9, g.shaftWidth * 0.8).toFixed(1));
    cheeseGuideSvg.classList.remove('cheese-guide-hidden');
  }

  // FEN -> cloud eval result, or null for a known miss (uncached FENs stay
  // misses for the session instead of being re-asked every time the
  // position recurs via undo). Network errors are not cached.
  const cheeseGuideCache = new Map();

  async function fetchCloudEval(fen, turn, timeoutMs) {
    if (cheeseGuideCache.has(fen)) return cheeseGuideCache.get(fen);
    const params = new URLSearchParams({ fen, multiPv: '1' });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 2500);
    try {
      const resp = await fetch('https://lichess.org/api/cloud-eval?' + params.toString(), {
        signal: ctrl.signal,
        headers: { Accept: 'application/json' }
      });
      if (!resp.ok) { cheeseGuideCache.set(fen, null); return null; }
      const json = await resp.json();
      const pv = json.pvs && json.pvs[0];
      if (!pv || !pv.moves) { cheeseGuideCache.set(fen, null); return null; }
      let evalText;
      if (typeof pv.mate === 'number') {
        // API scores are White-perspective: convert to side-to-move perspective.
        const sideMate = turn === 'w' ? pv.mate : -pv.mate;
        evalText = sideMate > 0 ? 'mate in ' + sideMate : 'mated in ' + (-sideMate);
      } else {
        const cp = turn === 'w' ? pv.cp : -pv.cp;
        const pawns = cp / 100;
        evalText = Math.abs(pawns) < 0.005 ? 'equal' : (cp > 0 ? '+' : '') + pawns.toFixed(2);
      }
      const result = {
        uci: pv.moves.split(' ')[0],
        pv: pv.moves.split(' ').filter(Boolean), // full principal variation, reused for the SAN line
        depth: json.depth,
        evalText
      };
      cheeseGuideCache.set(fen, result);
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  function matchUciMove(uciStr) {
    const from = { r: 8 - parseInt(uciStr[1], 10), c: uciStr.charCodeAt(0) - 97 };
    const to = { r: 8 - parseInt(uciStr[3], 10), c: uciStr.charCodeAt(2) - 97 };
    const promo = uciStr[4] ? uciStr[4].toLowerCase() : null;
    return generateLegalMoves(state, state.turn).find(m =>
      m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c &&
      (m.promotion || null) === promo) || null;
  }

  function refreshCheeseGuide() {
    const token = ++cheeseGuideToken;
    clearCheeseGuideArrow();
    if (!cheeseGuideOn || gameOver || modMode || pendingPromo) return;
    if (modeEl.value === 'online') return; // no engine help against a human opponent
    if (modeEl.value === 'ai' && state.turn !== humanColor()) {
      statusEl.textContent = '💡 Cheese Guide on — waiting for your turn…';
      return;
    }
    const stateRef = state;
    statusEl.textContent = '💡 Cheese Guide thinking…';
    setTimeout(async () => {
      if (token !== cheeseGuideToken || state !== stateRef || !cheeseGuideOn) return;
      // 1) Local engine first: it always answers (fairy/mod positions
      //    included), with the search score and the principal variation —
      //    not a one-ply static eval of the position after the move. The
      //    old order waited up to 10s on a single cloud request before
      //    falling back to a flat depth-3 search.
      const show = (move, label, evalText, pvSans) => {
        let line = pvSans && pvSans.length ? pvSans.join(' ') : '';
        if (!line) {
          const after = cloneState(state);
          const applied = cloneMove(move);
          applyMove(after, applied);
          line = toSAN(state, applied, after);
        }
        drawCheeseGuideArrow(move);
        statusEl.textContent = '💡 ' + label + ': ' + line + ' (' + evalText + ')' +
          (isInCheck(state, state.turn) ? ' — your king is in check!' : '');
      };
      // 0) Already-cached cloud result for this exact FEN: show it instantly
      //    (it is far deeper than the local search) instead of thinking first.
      const cachedFen = boardToFEN(state);
      if (cachedFen && cheeseGuideCache.has(cachedFen)) {
        const cached = cheeseGuideCache.get(cachedFen);
        if (cached && typeof cached.depth === 'number' && cached.depth >= 12) {
          const cloudMove = matchUciMove(cached.uci);
          if (cloudMove) {
            show(cloudMove, 'Stockfish', cached.evalText + ', depth ' + cached.depth, uciLineToSAN(state, cached.pv, 8));
            return;
          }
        }
      }
      let info = null;
      try {
        info = findBestMoveWithInfo(state, cheeseGuidePlan(state));
      } catch (e) { /* keep the status text; no arrow this turn */ }
      if (!info || !info.move || token !== cheeseGuideToken || state !== stateRef || !cheeseGuideOn) return;
      const localEval = formatGuideScore(info.score, state.turn) +
        (info.depth > 0 ? ', depth ' + info.depth : '');
      show(info.move, 'Cheese Guide', localEval, info.pv || []);
      // 2) Cloud upgrade (standard positions only): if Lichess has this FEN
      //    cached, its deep Stockfish line replaces the local arrow. A miss
      //    or an offline timeout now costs 2.5s in the BACKGROUND with the
      //    local answer already on screen, instead of blocking it.
      const fen = boardToFEN(state);
      if (!fen) return;
      let res = null;
      try { res = await fetchCloudEval(fen, state.turn, 2500); } catch (e) { return; }
      if (!res || token !== cheeseGuideToken || state !== stateRef || !cheeseGuideOn) return;
      if (typeof res.depth === 'number' && info.depth > 0 && res.depth < info.depth) return; // local search was deeper
      const cloudMove = matchUciMove(res.uci);
      if (!cloudMove) return;
      show(cloudMove, 'Stockfish', res.evalText + ', depth ' + res.depth, uciLineToSAN(state, res.pv, 8));
    }, 30);
  }

  function restoreStatusText() {
    const st = gameStatus(state);
    if (st.over) return; // mate/draw text already shown by updateStatus
    const side = state.turn === 'w' ? 'White' : 'Black';
    let text = side + ' to move';
    if (botConfigFor(state.turn)) text = botStatusText();
    else if (modeEl.value === 'online' && onlineColor) {
      text += state.turn === onlineColor ? ' (your move)' : " (opponent's move)";
    }
    if (st.inCheck) text += ' — ' + side + ' is in check!';
    statusEl.textContent = text;
    statusEl.classList.toggle('check', st.inCheck);
  }

  function updateStatus(soundKind) {
    const status = gameStatus(state);
    statusEl.classList.remove('check', 'over', 'checkmate', 'draw');
    resultEl.classList.remove('checkmate-result', 'draw-result');

    if (status.over) {
      gameOver = true;
      let text, result;
      if (status.reason === 'checkmate') {
        text = 'Checkmate! ' + (status.winner === 'w' ? 'White' : 'Black') + ' wins';
        result = '🏆 ' + text + ' — start a New Game to play again.';
        statusEl.classList.add('checkmate');
        resultEl.classList.add('checkmate-result');
        checkmateIcon.innerHTML = pieceIconHTML('k', status.winner);
        checkmateSub.textContent = (status.winner === 'w' ? 'White' : 'Black') + ' wins';
        checkmateOverlay.hidden = false;
        if (!mateAnimPlayed) {
          mateAnimPlayed = true;
          launchConfetti();
        }
        playSound('end');
      } else if (status.reason === 'stalemate') {
        text = 'Stalemate — draw';
        result = '🤝 Stalemate: the side to move has no legal moves but is not in check. Draw.';
        checkmateOverlay.hidden = true;
        mateAnimPlayed = false;
        if (moveAnimationsOn) {
          statusEl.classList.add('draw');
          resultEl.classList.add('draw-result');
        }
        playSound('end');
      } else {
        text = 'Draw — ' + status.reason;
        result = '🤝 Draw by ' + status.reason + '.';
        checkmateOverlay.hidden = true;
        mateAnimPlayed = false;
        if (moveAnimationsOn) {
          statusEl.classList.add('draw');
          resultEl.classList.add('draw-result');
        }
        playSound('end');
      }
      statusEl.textContent = text;
      statusEl.classList.add('over');
      resultEl.textContent = result;
      resultEl.hidden = false;
      reviewToggleBtn.hidden = history.length === 0;
    } else {
      gameOver = false;
      const side = state.turn === 'w' ? 'White' : 'Black';
      let text = side + ' to move';
      if (botConfigFor(state.turn)) text = botStatusText();
      else if (modeEl.value === 'online' && onlineColor) {
        text += state.turn === onlineColor ? ' (your move)' : " (opponent's move)";
      }
      if (status.inCheck) {
        text += ' — ' + side + ' is in check!';
        statusEl.classList.add('check');
        if (soundKind !== 'check') playSound('check');
      }
      statusEl.textContent = text;
      resultEl.hidden = true;
      reviewToggleBtn.hidden = true;
      checkmateOverlay.hidden = true;
      mateAnimPlayed = false;
      if (soundKind) playSound(soundKind);
    }
    refreshCheeseGuide();
  }

  function executeMove(move) {
    const mv = cloneMove(move);
    const after = cloneState(state);
    applyMove(after, mv);
    const san = toSAN(state, mv, after);

    history.push({
      prevState: state,
      prevLastMove: lastMove,
      san,
      capturedPiece: mv.capturedPiece,
      explodedPiece: mv.explodedPiece || null,
      mover: mv.piece.color
    });
    if (mv.capturedPiece) capturedBy[mv.piece.color].push(mv.capturedPiece);
    // A miner captured in this move exploded and destroyed the capturer, so
    // that piece goes to the miner owner's captured tray as well.
    if (mv.explodedPiece) capturedBy[opponent(mv.piece.color)].push(mv.explodedPiece);

    state = after;
    lastMove = { from: { ...mv.from }, to: { ...mv.to } };
    selected = null;
    selectedMoves = [];
    pendingPromo = null;
    promoModal.hidden = true;

    const statusAfter = gameStatus(state);
    let sound = 'move';
    if (statusAfter.over) sound = 'end';
    else if (statusAfter.inCheck) sound = 'check';
    else if (mv.explodedPiece) sound = 'explosion'; // a captured miner blew up the capturer
    else if (mv.capturedPiece) sound = 'capture';
    else if (mv.isCastle) sound = 'castle';

    render();
    animateExecutedMove(mv);
    updateStatus(sound);
    if (modeEl.value === 'online' && !receivingRemote && onlineSock && onlineSock.readyState === 1 && onlineColor) {
      onlineSock.send(JSON.stringify({
        type: 'move',
        move: { from: mv.from, to: mv.to, promotion: mv.promotion || null }
      }));
    }
    maybeAiMove();
    tryExecutePremove();
  }

  /**
   * Slides the just-moved piece from its origin square to its destination
   * (the board has already been re-rendered, so we animate the piece element
   * now sitting on the destination square). Also hops knights, sequences
   * castling (king slides, then the rook hops over it), shows the pawn during
   * promotion slides, and knocks the captured piece flying as the mover lands
   * — with a bigger burst still when a captured miner explodes.
   */
  function animateExecutedMove(mv) {
    if (suppressSlideAnim) { suppressSlideAnim = false; return; } // dragged moves land where the pointer let go
    if (!moveAnimationsOn) return; // Settings: piece movement animation off
    if (!boardEl.animate || typeof boardEl.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const token = ++moveAnimToken;
    moveAnimating = true;
    const dist = Math.max(Math.abs(mv.to.r - mv.from.r), Math.abs(mv.to.c - mv.from.c));
    // Castling slides the king a touch quicker so king + rook hop still
    // finishes within the ~520ms the computer waits before replying.
    const duration = mv.isCastle ? 210 : Math.min(200 + dist * 35, 420);
    const squareEl = (r, c) =>
      boardEl.querySelector('.square[data-r="' + r + '"][data-c="' + c + '"]');

    // opts: { delay, duration, hopHeight, zIndex }. Returns the time (ms from
    // the start of the animation) at which this piece finishes, or 0.
    const slidePiece = (from, to, shownGlyph, hop, impact, opts) => {
      const o = opts || {};
      const delay = o.delay || 0;
      const thisDuration = o.duration || duration;
      const fromSq = squareEl(from.r, from.c);
      const toSq = squareEl(to.r, to.c);
      const el = toSq && toSq.querySelector('.piece');
      if (!fromSq || !toSq || !el) return 0;
      const toRect = toSq.getBoundingClientRect();
      const dx = fromSq.getBoundingClientRect().left - toRect.left;
      const dy = fromSq.getBoundingClientRect().top - toRect.top;
      if (!dx && !dy) return 0;

      const original = el.innerHTML;
      if (shownGlyph) el.innerHTML = shownGlyph; // pawn morphs on landing
      el.style.zIndex = o.zIndex || '6';
      // CSS animations (e.g. checkmate bounce) outrank WAAPI transforms, so
      // suppress them during the slide; removing this restarts them on landing.
      const prevAnimation = el.style.animation;
      el.style.animation = 'none';
      const hopH = o.hopHeight != null ? o.hopHeight : Math.round((toRect.width || 64) * 0.38);
      const frames = hop
        ? [
            { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.05)' },
            { transform: 'translate(' + (dx * 0.55) + 'px,' + (dy * 0.55 - hopH) + 'px) scale(1.16)', offset: 0.45 },
            { transform: 'translate(' + (dx * 0.25) + 'px,' + (dy * 0.25 - hopH * 0.35) + 'px) scale(1.08)', offset: 0.75 },
            { transform: 'translate(0px,0px) scale(1)' }
          ]
        : [
            { transform: 'translate(' + dx + 'px,' + dy + 'px)' },
            { transform: 'translate(0px,0px)' }
          ];
      const anim = el.animate(frames, {
        duration: thisDuration,
        delay,
        // 'backwards' holds the piece at its origin during a delay (the
        // castling rook waits at home while the king slides first).
        fill: delay ? 'backwards' : 'none',
        easing: 'cubic-bezier(.25,.8,.35,1)'
      });
      anim.onfinish = () => {
        if (shownGlyph) el.innerHTML = original;
        el.style.zIndex = '';
        el.style.animation = prevAnimation;
      };
      if (impact) {
        // Landing punch for the capturing piece: squash, stretch, settle.
        el.animate([
          { transform: 'scale(1,1)' },
          { transform: 'scale(1.22,0.86)', offset: 0.35 },
          { transform: 'scale(0.94,1.1)', offset: 0.65 },
          { transform: 'scale(1,1)' }
        ], { duration: 220, delay: delay + thisDuration, easing: 'ease-out' });
      }
      return delay + thisDuration;
    };

    const absDr = Math.abs(mv.to.r - mv.from.r), absDc = Math.abs(mv.to.c - mv.from.c);
    const knightShaped = (absDr === 2 && absDc === 1) || (absDr === 1 && absDc === 2);
    slidePiece(mv.from, mv.to,
      mv.promotion ? pieceIconHTML('p', mv.piece.color) : null,
      knightShaped || mv.isEnPassant, // knights (and jesters tracing a knight step) hop; en passant pawns leap beside the victim
      !!mv.capturedPiece); // capturing pieces land with a punch
    let finishAt = duration;

    if (mv.isCastle) {
      // Castling in sequence: the king slides over first, then the rook hops
      // over the king to its square (it waits at its home square, held there
      // by the backwards fill, until the king has landed).
      const rookFrom = { r: mv.to.r, c: mv.isCastle === 'K' ? 7 : 0 };
      const rookTo = { r: mv.to.r, c: mv.isCastle === 'K' ? 5 : 3 };
      const rookDistance = Math.abs(rookTo.c - rookFrom.c);
      const rookDuration = Math.min(200 + rookDistance * 35, 420);
      finishAt = Math.max(finishAt, slidePiece(rookFrom, rookTo, null, true, false, {
        delay: duration,
        duration: rookDuration,
        zIndex: '7' // pass over the king, not through it
      }));
    }

    if (mv.capturedPiece) {
      const capPos = mv.isEnPassant ? { r: mv.from.r, c: mv.to.c } : mv.to;
      const capSq = squareEl(capPos.r, capPos.c);
      if (capSq) {
        const ghost = document.createElement('span');
        ghost.className = 'piece captured-ghost ' + mv.capturedPiece.color;
        if (mv.capturedPiece.type === 'j') ghost.classList.add('jester-piece');
        if (mv.capturedPiece.type === 'c') ghost.classList.add('cheese-piece');
        if (mv.capturedPiece.type === 'm') ghost.classList.add('miner-piece');
        if (mv.capturedPiece.type === 't') ghost.classList.add('cat-piece');
        if (mv.capturedPiece.type === 's') ghost.classList.add('soldier-piece');
        ghost.innerHTML = pieceIconHTML(mv.capturedPiece.type, mv.capturedPiece.color);
        capSq.appendChild(ghost);
        const landAt = duration * 0.78; // moment the capturing piece lands
        const exploded = !!mv.explodedPiece; // captured miner blew up the capturer
        const ghostDuration = duration + (exploded ? 280 : 180);
        finishAt = Math.max(finishAt, ghostDuration);
        const landFrac = landAt / ghostDuration;
        // Knock the captured piece flying in the direction the capturer travelled.
        const capRect = capSq.getBoundingClientRect();
        let flyX = 0, flyY = -capRect.width * 1.6;
        let vx = 0, vy = -capRect.width, vlen = capRect.width || 1;
        const fromSqForCap = squareEl(mv.from.r, mv.from.c);
        if (fromSqForCap) {
          const fr = fromSqForCap.getBoundingClientRect();
          vx = (capRect.left + capRect.width / 2) - (fr.left + fr.width / 2);
          vy = (capRect.top + capRect.height / 2) - (fr.top + fr.height / 2);
          vlen = Math.hypot(vx, vy) || 1;
          const flyDist = capRect.width * 1.7;
          flyX = vx / vlen * flyDist;
          flyY = vy / vlen * flyDist;
        }
        const spinDir = vx >= 0 ? 1 : -1;
        // Captured piece: trembles as the capturer closes in, squashes on
        // impact, then is launched in an arc (up, then falling away) spinning
        // in the direction of travel. A captured miner instead bursts in
        // place when it explodes.
        const ghostFrames = mv.isEnPassant && !exploded
          ? [ // en passant victim: flips over sideways beside the capturing pawn
              { opacity: 1, transform: 'translate(0px,0px) rotateX(0deg) scale(1)', offset: 0 },
              { opacity: 1, transform: 'translate(2px,0px) rotateX(18deg) scale(1.02)', offset: Math.max(0, landFrac - 0.05) },
              { opacity: 1, transform: 'translate(0px,-3px) rotateX(75deg) scale(0.92)', offset: landFrac },
              { opacity: 0, transform: 'translate(' + (flyX * 0.45) + 'px,' + (flyY * 0.45 - capRect.width * 0.35) + 'px) rotateX(180deg) scale(0.45)', offset: 1 }
            ]
          : exploded
          ? [
              { opacity: 1, transform: 'translate(0px,0px) scale(1) rotate(0deg)', offset: 0 },
              { opacity: 1, transform: 'translate(2px,0px) scale(1) rotate(2deg)', offset: Math.max(0, landFrac - 0.05) },
              { opacity: 1, transform: 'translate(0px,0px) scale(1.35) rotate(8deg)', offset: landFrac },
              { opacity: 0, transform: 'translate(0px,' + (-capRect.width * 0.45) + 'px) scale(1.7) rotate(40deg)', offset: 1 }
            ]
          : [
              { opacity: 1, transform: 'translate(0px,0px) scale(1) rotate(0deg)', offset: 0 },
              { opacity: 1, transform: 'translate(2px,0px) scale(1.02) rotate(2deg)', offset: Math.max(0, landFrac - 0.05) },
              { opacity: 1, transform: 'translate(0px,0px) scale(1.15,0.82) rotate(' + (-7 * spinDir) + 'deg)', offset: landFrac },
              { opacity: 1, transform: 'translate(' + (flyX * 0.2) + 'px,' + (flyY * 0.2 - capRect.width * 0.28) + 'px) scale(1.1) rotate(' + (90 * spinDir) + 'deg)', offset: Math.min(1, landFrac + 0.12) },
              { opacity: 0.9, transform: 'translate(' + (flyX * 0.55) + 'px,' + (flyY * 0.55 - capRect.width * 0.5) + 'px) scale(0.8) rotate(' + (200 * spinDir) + 'deg)', offset: (landFrac + 1) / 2 },
              { opacity: 0, transform: 'translate(' + flyX + 'px,' + flyY + 'px) scale(0.35) rotate(' + (320 * spinDir) + 'deg)', offset: 1 }
            ];
        const anim = ghost.animate(ghostFrames, {
          duration: ghostDuration, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards'
        });
        anim.onfinish = () => ghost.remove();
        setTimeout(() => ghost.remove(), ghostDuration + 80); // fallback cleanup

        if (exploded) {
          // The capturer was destroyed by the blast: show it at the moment of
          // impact, then thrown spinning back the way it came from.
          const boom = document.createElement('span');
          boom.className = 'piece captured-ghost ' + mv.explodedPiece.color;
          if (mv.explodedPiece.type === 'j') boom.classList.add('jester-piece');
          if (mv.explodedPiece.type === 'c') boom.classList.add('cheese-piece');
          if (mv.explodedPiece.type === 'm') boom.classList.add('miner-piece');
          if (mv.explodedPiece.type === 't') boom.classList.add('cat-piece');
          if (mv.explodedPiece.type === 's') boom.classList.add('soldier-piece');
          boom.innerHTML = pieceIconHTML(mv.explodedPiece.type, mv.explodedPiece.color);
          capSq.appendChild(boom);
          const revX = -(vx / vlen) * capRect.width * 1.5;
          const revY = -(vy / vlen) * capRect.width * 1.5;
          const boomAnim = boom.animate([
            { opacity: 0, transform: 'translate(0px,0px) scale(1.2) rotate(0deg)', offset: 0 },
            { opacity: 0, transform: 'translate(0px,0px) scale(1.2) rotate(0deg)', offset: Math.max(0, landFrac - 0.02) },
            { opacity: 1, transform: 'translate(0px,0px) scale(1.3) rotate(' + (-12 * spinDir) + 'deg)', offset: landFrac },
            { opacity: 1, transform: 'translate(' + (revX * 0.5) + 'px,' + (revY * 0.5 - capRect.width * 0.35) + 'px) scale(1) rotate(' + (-160 * spinDir) + 'deg)', offset: (landFrac + 1) / 2 },
            { opacity: 0, transform: 'translate(' + revX + 'px,' + revY + 'px) scale(0.4) rotate(' + (-320 * spinDir) + 'deg)', offset: 1 }
          ], { duration: ghostDuration, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
          boomAnim.onfinish = () => boom.remove();
          setTimeout(() => boom.remove(), ghostDuration + 80);
          // The whole board shudders with the blast.
          boardWrapEl.animate([
            { transform: 'translate(0px,0px)' },
            { transform: 'translate(3px,-2px)' },
            { transform: 'translate(-3px,2px)' },
            { transform: 'translate(0px,0px)' }
          ], { duration: 260, delay: landAt, easing: 'ease-out' });
        }

        // Shockwave ring expanding from the captured square on impact.
        const ring = document.createElement('span');
        ring.className = 'capture-ring' + (exploded ? ' exploded' : '');
        capSq.appendChild(ring);
        const ringDuration = exploded ? 430 : 310;
        const ringAnim = ring.animate([
          { transform: 'scale(0.35)', opacity: exploded ? 1 : 0.85 },
          { transform: 'scale(1.55)', opacity: 0 }
        ], { duration: ringDuration, delay: landAt, easing: 'ease-out' });
        ringAnim.onfinish = () => ring.remove();
        setTimeout(() => ring.remove(), landAt + ringDuration + 80);

        // Impact flash on the captured square as the capturer lands.
        capSq.animate([
          { boxShadow: 'inset 0 0 0 100px rgba(255,90,50,0.65)' },
          { boxShadow: 'inset 0 0 0 100px rgba(255,90,50,0)' }
        ], { duration: 340, delay: landAt, easing: 'ease-out' });

        // Spark burst from the captured square (bigger for a miner explosion).
        setTimeout(() => {
          const sparkColors = ['#ffd54f', '#ff7043', '#fff8e1', '#e53935'];
          const sparkCount = exploded ? 20 : 9;
          for (let i = 0; i < sparkCount; i++) {
            const spark = document.createElement('span');
            spark.className = 'capture-spark';
            const size = 4 + Math.random() * 5 + (exploded ? 3 : 0);
            spark.style.width = size.toFixed(0) + 'px';
            spark.style.height = size.toFixed(0) + 'px';
            spark.style.marginLeft = (-size / 2).toFixed(0) + 'px';
            spark.style.marginTop = (-size / 2).toFixed(0) + 'px';
            spark.style.background = sparkColors[i % sparkColors.length];
            capSq.appendChild(spark);
            const ang = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.5;
            const distPx = capRect.width * (0.45 + Math.random() * 0.4);
            const sx = Math.cos(ang) * distPx, sy = Math.sin(ang) * distPx;
            const sAnim = spark.animate([
              { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
              { transform: 'translate(' + sx + 'px,' + sy + 'px) scale(0.3)', opacity: 0 }
            ], { duration: 300, easing: 'cubic-bezier(.17,.67,.35,1)', fill: 'forwards' });
            sAnim.onfinish = () => spark.remove();
            setTimeout(() => spark.remove(), 380); // fallback cleanup
          }
        }, landAt);
      }
    }

    setTimeout(() => {
      if (token === moveAnimToken) moveAnimating = false;
    }, finishAt + 40);
  }

  function cancelMoveAnimation() {
    moveAnimToken++;
    moveAnimating = false;
  }

  /* ---------- Online multiplayer (automatic matchmaking via server.js) ---------- */

  function setOnlineStatus(msg, isError) {
    onlineStatusEl.textContent = msg;
    onlineStatusEl.classList.toggle('error', !!isError);
  }

  function updateOnlineButtons() {
    // Exactly one action is offered at a time: Play Online while idle,
    // Cancel while searching, Leave Game while matched.
    onlinePlayBtn.hidden = onlineQueueing || onlineConnected;
    onlinePlayBtn.disabled = onlineQueueing || onlineConnected;
    onlineCancelBtn.hidden = !onlineQueueing;
    onlineLeaveBtn.hidden = !onlineConnected;
  }

  function onlineWsUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    // If served by server.js (any port except Live Server's 5500), use the same
    // host; otherwise (Live Server / file://) default to the local game server.
    const host = (location.port && location.port !== '5500') ? location.host : 'localhost:8080';
    return proto + '//' + host;
  }

  function teardownOnlineSocket() {
    const sock = onlineSock;
    onlineSock = null;
    onlineColor = null;
    onlineQueueing = false;
    onlineConnected = false;
    receivingRemote = false;
    pendingOnlineAction = null;
    if (sock) {
      // Silence handlers first so this intentional close does not fire
      // the "connection lost" path in onclose.
      sock.onopen = sock.onmessage = sock.onerror = sock.onclose = null;
      try { sock.close(); } catch (e) { /* ignore */ }
    }
    updateOnlineButtons();
  }

  function sendOnlineAction(action) {
    if (onlineSock && onlineSock.readyState === 1) {
      onlineSock.send(JSON.stringify(action));
      return;
    }
    pendingOnlineAction = action;
    if (onlineSock && onlineSock.readyState === 0) return; // already connecting
    let sock;
    try {
      sock = new WebSocket(onlineWsUrl());
    } catch (e) {
      onlineQueueing = false;
      updateOnlineButtons();
      setOnlineStatus('Could not create a connection. Run "node server.js" and open the address it prints.', true);
      return;
    }
    onlineSock = sock;
    sock.onopen = () => {
      if (sock !== onlineSock) return; // stale socket, superseded meanwhile
      if (pendingOnlineAction) {
        const queuedAction = pendingOnlineAction;
        pendingOnlineAction = null;
        sock.send(JSON.stringify(queuedAction));
        if (queuedAction.type === 'find-match') {
          onlineQueueing = true;
          setOnlineStatus('Searching for opponent...');
          statusEl.textContent = 'Searching for opponent...';
          updateOnlineButtons();
        }
      }
    };
    sock.onmessage = (e) => { if (sock === onlineSock) handleOnlineMessage(e); };
    sock.onerror = () => {
      if (sock !== onlineSock) return;
      setOnlineStatus('Could not connect. Make sure "node server.js" is running, then open the address it prints (http://localhost:8080).', true);
    };
    sock.onclose = () => {
      if (sock !== onlineSock) return; // stale socket (torn down on purpose)
      onlineSock = null;
      const wasQueueing = onlineQueueing;
      const wasMatched = onlineConnected;
      onlineQueueing = false;
      onlineConnected = false;
      onlineColor = null;
      pendingOnlineAction = null;
      updateOnlineButtons();
      if (modeEl.value === 'online' && (wasQueueing || wasMatched)) {
        setOnlineStatus('Connection lost. Press Play Online to try again.', true);
        statusEl.textContent = 'Connection lost';
      }
    };
  }

  function playOnline() {
    if (onlineQueueing || onlineConnected) return;
    onlineQueueing = true;
    setOnlineStatus('Searching for opponent...');
    statusEl.textContent = 'Searching for opponent...';
    updateOnlineButtons();
    sendOnlineAction({ type: 'find-match' });
  }

  function cancelMatchmaking() {
    if (!onlineQueueing) return;
    onlineQueueing = false;
    if (onlineSock && onlineSock.readyState === 1) {
      onlineSock.send(JSON.stringify({ type: 'cancel-matchmaking' }));
    } else if (pendingOnlineAction && pendingOnlineAction.type === 'find-match') {
      pendingOnlineAction = null; // never reached the server; just drop it
    }
    setOnlineStatus('Matchmaking cancelled. Press Play Online to search again.');
    statusEl.textContent = 'Press Play Online to find an opponent';
    updateOnlineButtons();
  }

  function handleOnlineMessage(e) {
    let msg;
    try { msg = JSON.parse(e.data); } catch (err) { return; }

    if (msg.type === 'searching') {
      onlineQueueing = true;
      updateOnlineButtons();
      setOnlineStatus('Searching for opponent...');
      statusEl.textContent = 'Searching for opponent...';
    } else if (msg.type === 'match-found') {
      onlineQueueing = false;
      onlineColor = msg.color;
      onlineConnected = true;
      updateOnlineButtons();
      setOnlineStatus('Opponent found — you play ' + (msg.color === 'w' ? 'White' : 'Black') + '. Good luck!');
      newGame(); // resets the board with our assigned color/orientation
    } else if (msg.type === 'matchmaking-cancelled') {
      onlineQueueing = false;
      updateOnlineButtons();
      setOnlineStatus('Matchmaking cancelled. Press Play Online to search again.');
      if (modeEl.value === 'online' && !onlineConnected) {
        statusEl.textContent = 'Press Play Online to find an opponent';
      }
    } else if (msg.type === 'move') {
      if (!onlineConnected || !msg.move) return;
      const want = msg.move;
      const match = generateLegalMoves(state, state.turn).find(m =>
        m.from.r === want.from.r && m.from.c === want.from.c &&
        m.to.r === want.to.r && m.to.c === want.to.c &&
        (m.promotion || null) === (want.promotion || null));
      if (!match) {
        setOnlineStatus('Move sync error: received move does not match this position. Both players should press Play Online to start a new match.', true);
        return;
      }
      receivingRemote = true;
      try { executeMove(match); } finally { receivingRemote = false; }
    } else if (msg.type === 'error') {
      setOnlineStatus(msg.message || 'Server error.', true);
    } else if (msg.type === 'opponent-left') {
      onlineConnected = false;
      onlineColor = null;
      onlineQueueing = false;
      premove = null;
      selectedWasPremove = false;
      updateOnlineButtons();
      setOnlineStatus('Your opponent disconnected. Press Play Online to find a new opponent.', true);
      statusEl.textContent = 'Opponent disconnected';
    }
  }

  function leaveOnline() {
    // Tell the server first so the opponent is notified right away;
    // closing the socket (in teardown) also notifies via server cleanup.
    if (onlineSock && onlineSock.readyState === 1) {
      try {
        onlineSock.send(JSON.stringify({ type: onlineConnected ? 'leave' : 'cancel-matchmaking' }));
      } catch (e) { /* teardown still closes below */ }
    }
    teardownOnlineSocket();
    modeEl.value = 'ai';
    setOnlineStatus('Not connected.');
    newGame();
  }

  /* ---------- Post-game review (engine-scores every played move) ---------- */

  const REVIEW_DEPTH = 3;

  function cloneCapturedBy(cap) {
    return { w: cap.w.map(p => ({ ...p })), b: cap.b.map(p => ({ ...p })) };
  }

  const REVIEW_LABELS = { best: 'Best', excellent: 'Excellent', good: 'Good', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };

  function classifyLoss(loss) {
    if (loss <= 10) return 'best';
    if (loss <= 25) return 'excellent';
    if (loss <= 50) return 'good';
    if (loss <= 100) return 'inaccuracy';
    if (loss <= 250) return 'mistake';
    return 'blunder';
  }

  function clampCp(cp) { return Math.max(-1200, Math.min(1200, cp)); }
  function moveAccuracy(loss) { return Math.max(0, 100 - Math.min(loss, 300) / 3); }

  // Rebuild every position/captured-tray/last-move along the recorded game
  // from the history chain (positions[i] is the position after i entries).
  function buildReviewPositions() {
    const n = history.length;
    reviewPositions = [];
    reviewLastMoves = [];
    for (let i = 0; i <= n; i++) {
      reviewPositions.push(cloneState(i < n ? history[i].prevState : state));
      const lm = i < n ? history[i].prevLastMove : lastMove;
      reviewLastMoves.push(lm ? { from: { ...lm.from }, to: { ...lm.to } } : null);
    }
    const removeOne = (arr, piece) => {
      const idx = arr.findIndex(p => p.type === piece.type && p.color === piece.color);
      if (idx >= 0) arr.splice(idx, 1);
    };
    let cap = cloneCapturedBy(capturedBy);
    reviewCaptured = new Array(n + 1);
    reviewCaptured[n] = cloneCapturedBy(cap);
    for (let i = n - 1; i >= 0; i--) {
      const e = history[i];
      if (e.prevCapturedBy) {
        cap = cloneCapturedBy(e.prevCapturedBy); // mod-edit entry restores its snapshot
      } else {
        if (e.capturedPiece) removeOne(cap[e.mover], e.capturedPiece);
        if (e.explodedPiece) removeOne(cap[opponent(e.mover)], e.explodedPiece);
      }
      reviewCaptured[i] = cloneCapturedBy(cap);
    }
  }

  // Score the move played at history[idx] against the engine's best move
  // (depth REVIEW_DEPTH): centipawn loss from the mover's perspective.
  function reviewPly(idx) {
    const entry = history[idx];
    const before = entry.prevState;
    const afterPos = reviewPositions[idx + 1];
    const played = generateLegalMoves(before, before.turn).find(m => {
      const nx = cloneState(before);
      applyMove(nx, cloneMove(m));
      return boardToFEN(nx) === boardToFEN(afterPos);
    });
    if (!played) return null; // a mod jump, not a real move — nothing to score

    resetSearchHeuristics();
    searchNodes = 0;
    const st = cloneState(before);
    const root = searchRootMoves(st, REVIEW_DEPTH, orderMoves(st, generateLegalMoves(st, st.turn)));
    const mover = before.turn;
    const toMoverCp = (whiteCp) => mover === 'w' ? whiteCp : -whiteCp;
    const bestCp = clampCp(toMoverCp(root.bestScore));
    // Exact score of the played move (full window, like the root search).
    const st2 = cloneState(before);
    const playedInSt2 = generateLegalMoves(st2, st2.turn).find(m => sameMove(m, played));
    let playedCp = bestCp;
    let playedWhiteRaw = root.bestScore; // White-perspective score after the played move (for the eval bar)
    if (playedInSt2) {
      const undo = makeMove(st2, playedInSt2);
      try {
        playedWhiteRaw = search(st2, REVIEW_DEPTH - 1, -Infinity, Infinity, 1);
        playedCp = clampCp(toMoverCp(playedWhiteRaw));
      } finally { unmakeMove(st2, undo); }
    }
    const loss = Math.max(0, Math.round(bestCp - playedCp));
    let bestSan = null;
    if (root.bestMoves[0]) {
      const bAfter = cloneState(before);
      const bMove = cloneMove(root.bestMoves[0]);
      applyMove(bAfter, bMove);
      bestSan = toSAN(before, bMove, bAfter);
    }
    return {
      idx, san: entry.san, mover, loss, label: classifyLoss(loss), bestSan,
      evalWhite: playedWhiteRaw,
      bestFrom: root.bestMoves[0] ? { ...root.bestMoves[0].from } : null,
      bestTo: root.bestMoves[0] ? { ...root.bestMoves[0].to } : null
    };
  }

  async function runReview() {
    const token = ++reviewToken;
    exitPreview(false);
    buildReviewPositions();
    const plyIdxs = history.map((e, i) => i).filter(i => history[i].san !== '✎ edited');
    reviewEntries = [];
    reviewListEl.innerHTML = '';
    reviewSummaryEl.textContent = 'Reviewing every move with the engine (depth ' + REVIEW_DEPTH + ')…';
    updateReviewEvalBar(0);
    reviewEvalScoreEl.textContent = 'reviewing…';
    reviewExplainEl.textContent = 'Scoring every move…';
    reviewProgressEl.textContent = plyIdxs.length ? 'Scoring move 1 / ' + plyIdxs.length + '…' : '';
    for (let k = 0; k < plyIdxs.length; k++) {
      if (token !== reviewToken) return; // game restarted / review superseded
      const r = reviewPly(plyIdxs[k]);
      if (r) reviewEntries.push(r);
      reviewProgressEl.textContent = 'Scoring move ' + (k + 1) + ' / ' + plyIdxs.length + '…';
      await new Promise(res => setTimeout(res, 0)); // let the progress paint between searches
    }
    if (token !== reviewToken) return;
    reviewProgressEl.textContent = '';
    renderReviewResults();
  }

  // White's winning chances from a White-perspective centipawn score (mate scores clamp).
  function reviewWinPercent(whiteCp) {
    const cp = clampCp(whiteCp);
    return 100 / (1 + Math.pow(10, -cp / 400));
  }

  function updateReviewEvalBar(whiteCp) {
    const pct = reviewWinPercent(whiteCp);
    reviewEvalWhiteEl.style.width = pct.toFixed(1) + '%';
    reviewEvalWhiteLabelEl.textContent = 'White ' + Math.round(pct) + '%';
    reviewEvalBlackLabelEl.textContent = 'Black ' + Math.round(100 - pct) + '%';
    reviewEvalScoreEl.textContent = formatGuideScore(whiteCp, 'w');
  }

  function finalReviewEval() {
    if (reviewEntries && reviewEntries.length) return reviewEntries[reviewEntries.length - 1].evalWhite;
    return evaluate(state);
  }

  function updateReviewExplain(entry) {
    reviewExplainEl.innerHTML = '';
    const title = document.createElement('strong');
    const body = document.createElement('p');
    if (!entry) {
      title.textContent = 'Final position';
      body.textContent = resultEl.hidden ? 'The game is still in progress.' : resultEl.textContent;
      reviewExplainEl.appendChild(title);
      reviewExplainEl.appendChild(body);
      return;
    }
    const pos = reviewPositions[entry.idx];
    const noTxt = pos.fullmove + (entry.mover === 'w' ? '. ' : '… ');
    title.textContent = noTxt + entry.san + ' — ' + REVIEW_LABELS[entry.label];
    const bestTxt = entry.bestSan && entry.bestSan !== entry.san ? ' Best was ' + entry.bestSan + '.' : '';
    const missed = entry.loss > 10 ? ' It gives up ' + entry.loss + 'cp vs the best move.' : '';
    const lines = {
      best: 'The engine’s first choice — nothing better exists.' + missed,
      excellent: 'Nearly best — only a fraction below the top move.' + missed,
      good: 'A solid move with a small concession.' + missed + bestTxt,
      inaccuracy: 'A small slip that worsens the position a little.' + missed + bestTxt,
      mistake: 'A clear mistake that gives up a lot of ground.' + missed + bestTxt,
      blunder: 'A serious error that loses material or allows mate.' + missed + bestTxt
    };
    body.textContent = lines[entry.label] + ' Evaluation after: ' + formatGuideScore(entry.evalWhite, entry.mover) + ' for ' + (entry.mover === 'w' ? 'White' : 'Black') + '.';
    reviewExplainEl.appendChild(title);
    reviewExplainEl.appendChild(body);
  }

  function renderReviewResults() {
    reviewListEl.innerHTML = '';
    reviewSummaryEl.innerHTML = '';
    if (!reviewEntries || !reviewEntries.length) {
      reviewSummaryEl.textContent = 'No moves to review.';
      updateReviewExplain(null);
      return;
    }
    const by = { w: [], b: [] };
    reviewEntries.forEach(e => by[e.mover].push(e));
    const stats = document.createElement('div');
    stats.className = 'review-stats';
    for (const c of ['w', 'b']) {
      const moves = by[c];
      if (!moves.length) continue;
      const acc = Math.round(moves.reduce((s, e) => s + moveAccuracy(e.loss), 0) / moves.length);
      const count = (label) => moves.filter(e => e.label === label).length;
      const bits = [];
      if (count('best')) bits.push(count('best') + ' best');
      if (count('excellent')) bits.push(count('excellent') + ' excellent');
      if (count('blunder')) bits.push(count('blunder') + ' blunder' + (count('blunder') > 1 ? 's' : ''));
      if (count('mistake')) bits.push(count('mistake') + ' mistake' + (count('mistake') > 1 ? 's' : ''));
      if (count('inaccuracy')) bits.push(count('inaccuracy') + ' inaccurac' + (count('inaccuracy') > 1 ? 'ies' : 'y'));
      const card = document.createElement('div');
      card.className = 'review-stat';
      const side = document.createElement('div');
      side.className = 'rv-side';
      side.textContent = c === 'w' ? 'White' : 'Black';
      const accEl = document.createElement('div');
      accEl.className = 'rv-acc';
      accEl.textContent = acc + '%';
      const countsEl = document.createElement('div');
      countsEl.className = 'rv-counts';
      countsEl.textContent = bits.length ? bits.join(' · ') : 'clean game';
      card.appendChild(side);
      card.appendChild(accEl);
      card.appendChild(countsEl);
      stats.appendChild(card);
    }
    reviewSummaryEl.appendChild(stats);
    let worst = reviewEntries[0];
    reviewEntries.forEach(e => { if (e.loss > worst.loss) worst = e; });
    if (worst.loss > 25) {
      const worstEl = document.createElement('p');
      worstEl.className = 'review-worst';
      worstEl.textContent = 'Worst move: ' + worst.san + ' (−' + worst.loss + 'cp' +
        (worst.bestSan && worst.bestSan !== worst.san ? ', best was ' + worst.bestSan : '') + ')';
      reviewSummaryEl.appendChild(worstEl);
    }
    reviewEntries.forEach((e, i) => {
      e._pos = i;
      const pos = reviewPositions[e.idx];
      const li = document.createElement('li');
      if (e.bestSan && e.bestSan !== e.san) li.title = 'Best: ' + e.bestSan;
      const mvSpan = document.createElement('span');
      mvSpan.className = 'rv-move';
      mvSpan.textContent = pos.fullmove + (e.mover === 'w' ? '. ' : '… ') + e.san;
      const badge = document.createElement('span');
      badge.className = 'rv-badge rv-' + e.label;
      badge.textContent = REVIEW_LABELS[e.label] + (e.loss > 10 ? ' −' + e.loss : '');
      li.appendChild(mvSpan);
      li.appendChild(badge);
      e._li = li;
      li.addEventListener('click', () => enterPreview(e));
      reviewListEl.appendChild(li);
    });
    reviewCursor = -1;
    updateReviewEvalBar(finalReviewEval());
    updateReviewExplain(null);
  }

  function reviewGoTo(idx) {
    if (!reviewEntries || !reviewEntries.length) return;
    if (idx < 0) idx = 0;
    if (idx > reviewEntries.length - 1) idx = reviewEntries.length - 1;
    enterPreview(reviewEntries[idx]);
  }

  function enterPreview(entry) {
    if (!reviewEntries) return;
    if (!reviewing) {
      reviewLive = { state, lastMove, capturedBy, selected, selectedMoves, gameOver };
    }
    reviewing = true;
    const posIdx = entry.idx + 1;
    state = cloneState(reviewPositions[posIdx]);
    capturedBy = cloneCapturedBy(reviewCaptured[posIdx]);
    const lm = reviewLastMoves[posIdx];
    lastMove = lm ? { from: { ...lm.from }, to: { ...lm.to } } : null;
    selected = null;
    selectedMoves = [];
    selectedWasPremove = false;
    gameOver = gameStatus(state).over;
    [...reviewListEl.children].forEach(li => li.classList.remove('review-active'));
    if (entry._li) entry._li.classList.add('review-active');
    reviewCloseBtn.hidden = false;
    checkmateOverlay.hidden = true; // don't cover the previewed position; exitPreview's updateStatus restores it
    reviewCursor = entry._pos !== undefined ? entry._pos : reviewEntries.indexOf(entry);
    reviewHighlight = entry.bestFrom && entry.bestTo
      ? { from: entry.bestFrom, to: entry.bestTo, san: entry.bestSan }
      : null;
    render();
    updateReviewEvalBar(entry.evalWhite);
    updateReviewExplain(entry);
    const stNow = gameStatus(state);
    statusEl.textContent = 'Reviewing: ' + entry.san + ' (' + (entry.mover === 'w' ? 'White' : 'Black') + ', ' + REVIEW_LABELS[entry.label] + (entry.loss > 10 ? ', −' + entry.loss + 'cp' : '') + ')';
    statusEl.classList.remove('check', 'over', 'checkmate', 'draw');
    if (stNow.inCheck && !stNow.over) statusEl.classList.add('check');
  }

  function exitPreview(restoreStatus = true) {
    if (!reviewing || !reviewLive) return;
    state = reviewLive.state;
    lastMove = reviewLive.lastMove;
    capturedBy = reviewLive.capturedBy;
    selected = reviewLive.selected;
    selectedMoves = reviewLive.selectedMoves;
    gameOver = reviewLive.gameOver;
    reviewing = false;
    reviewLive = null;
    reviewCloseBtn.hidden = true;
    reviewCursor = -1;
    reviewHighlight = null;
    [...reviewListEl.children].forEach(li => li.classList.remove('review-active'));
    render();
    if (restoreStatus) updateStatus(null);
    if (reviewEntries && reviewEntries.length) {
      updateReviewEvalBar(finalReviewEval());
      updateReviewExplain(null);
    }
  }

  function maybeAiMove() {
    const bot = botConfigFor(state.turn);
    if (!bot || gameOver || botPaused) return;
    const token = ++aiToken;
    statusEl.textContent = botStatusText();
    // Vs Computer keeps the original 520ms beat (lets the player's move
    // animation finish); Bot vs Bot uses the chosen watch speed. executeMove
    // calls back in here, so the bots keep playing each other until the game
    // ends, the mode changes, or the spectator pauses.
    const delay = isBotVsBot() ? (parseInt(botSpeedEl.value, 10) || 520) : 520;
    setTimeout(() => {
      if (token !== aiToken) return; // game was reset / undone / paused meanwhile
      const best = findBestMove(state, bot.depth, bot);
      if (best) executeMove(best);
    }, delay);
  }

  /* ---------- Premoves (queued move set during the opponent's turn) ---------- */

  function localHumanColor() {
    return modeEl.value === 'online' ? onlineColor : humanColor();
  }

  function premoveEligible() {
    if (!premovesOn || gameOver || pendingPromo || moveAnimating || modMode || isBotVsBot()) return false;
    if (modeEl.value === 'online') return !!(onlineConnected && onlineColor);
    return isAiMode();
  }

  // True while the local player is waiting for the opponent (their move is next).
  function premoveActiveTurn() {
    if (!premoveEligible()) return false;
    const mine = localHumanColor();
    return !!mine && state.turn !== mine;
  }

  // Own-turn pieces use legal moves; premove destinations use pseudo moves
  // (the position will change before the premove is validated and played).
  function selectionMovesFor(color) {
    return color === state.turn ? generateLegalMoves(state, state.turn) : generatePseudoMoves(state, color);
  }

  function setPremove(fromSq, move) {
    premove = {
      from: { r: fromSq.r, c: fromSq.c },
      to: { r: move.to.r, c: move.to.c },
      promotion: move.promotion ? 'q' : null, // premoved promotions always queen
      color: move.piece ? move.piece.color : opponent(state.turn)
    };
    selected = null;
    selectedMoves = [];
    selectedWasPremove = false;
    render();
    statusEl.textContent = 'Premove set: ' + squareName(fromSq.r, fromSq.c) + ' → ' + squareName(move.to.r, move.to.c) + ' (queued for your turn)';
  }

  // Runs at the end of executeMove: if the move just played handed the turn
  // to the premoving player, play the queued move if it is still legal.
  function tryExecutePremove() {
    if (!premove) return;
    if (gameOver) { premove = null; return; }
    if (state.turn !== premove.color) return;
    const want = premove;
    premove = null;
    const match = generateLegalMoves(state, state.turn).find(m =>
      m.from.r === want.from.r && m.from.c === want.from.c &&
      m.to.r === want.to.r && m.to.c === want.to.c &&
      (m.promotion || null) === (want.promotion || null));
    if (match) {
      // The opponent's move that handed us the turn may still be executing
      // with receivingRemote set; the premove is our own move, so broadcast it.
      const wasRemote = receivingRemote;
      receivingRemote = false;
      try { executeMove(match); } finally { receivingRemote = wasRemote; }
    } else {
      statusEl.textContent = 'Premove ' + squareName(want.from.r, want.from.c) + ' → ' + squareName(want.to.r, want.to.c) + ' is not possible now — discarded';
    }
  }

  function onSquareClick(r, c) {
    if (modMode) { applyModTool(r, c); return; }
    if (reviewing) return; // previewing a past position — board input is locked
    if (r < 0 || c < 0 || r >= state.board.length || c >= state.board[0].length) return;
    if (modeEl.value === 'online' && (!onlineConnected || !onlineColor)) return;
    if (gameOver || pendingPromo || moveAnimating) return;
    if (isBotVsBot()) return; // spectator mode: the bots play themselves
    const premoving = premoveActiveTurn();
    if (modeEl.value === 'online' && !premoving && state.turn !== onlineColor) return;
    if (isAiMode() && !premoving && state.turn !== humanColor()) return;

    // Clicking the premoved piece again cancels the premove
    if (premoving && premove && premove.from.r === r && premove.from.c === c) {
      premove = null;
      selected = null;
      selectedMoves = [];
      selectedWasPremove = false;
      statusEl.textContent = 'Premove cancelled';
      render();
      return;
    }

    // Clicking a highlighted destination executes the move (or queues a premove)
    if (selected) {
      const candidates = selectedMoves.filter(m => m.to.r === r && m.to.c === c);
      if (candidates.length > 0) {
        if (premoving) {
          setPremove(selected, candidates[0]);
          return;
        }
        if (selectedWasPremove) {
          // Selection was made on the opponent's turn but the turn has now
          // flipped (opponent just moved): revalidate against legal moves.
          const legal = generateLegalMoves(state, state.turn).find(m =>
            m.from.r === selected.r && m.from.c === selected.c &&
            m.to.r === r && m.to.c === c &&
            (m.promotion || null) === (candidates[0].promotion || null));
          selected = null;
          selectedMoves = [];
          selectedWasPremove = false;
          if (legal) executeMove(legal);
          else {
            statusEl.textContent = 'Premove is not possible now — discarded';
            render();
          }
          return;
        }
        if (candidates[0].promotion) {
          pendingPromo = { from: { ...selected }, to: { r, c }, color: state.turn };
          showPromoChoices(state.turn);
          return;
        }
        executeMove(candidates[0]);
        return;
      }
    }

    const piece = state.board[r][c];
    const selectColor = premoving ? opponent(state.turn) : state.turn;
    const canSelect = piece && piece.color === selectColor &&
      (!isAiMode() || premoving || piece.color === humanColor());

    if (selected && selected.r === r && selected.c === c) {
      selected = null;
      selectedMoves = [];
      selectedWasPremove = false;
    } else if (canSelect) {
      selected = { r, c };
      selectedWasPremove = premoving;
      selectedMoves = selectionMovesFor(selectColor)
        .filter(m => m.from.r === r && m.from.c === c);
      if (selectedMoves.length === 0) { selected = null; }
      if (piece.type === 'j') {
        // Explain what the Jester is (or isn't) tracing, instead of silently
        // showing no dots.
        const oppLast = state.lastMoveByColor && state.lastMoveByColor[opponent(piece.color)];
        const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king', m: 'miner', c: 'cheese', t: 'cat', s: 'soldier' };
        statusEl.textContent = !oppLast
          ? 'Jester: no opponent move to trace yet — it stays put until the opponent moves.'
          : 'Jester tracing the opponent\'s last move (' + (names[oppLast.effectiveType] || oppLast.effectiveType) + ')' +
            (selectedMoves.length ? ' — dots show its moves.' : ' — no legal moves from here.');
      }
    } else {
      selected = null;
      selectedMoves = [];
    }
    render();
  }

  /* ---- Drag & drop pieces (mouse + touch, one Pointer Events code path) ----
     Press-and-drag a piece onto a highlighted square to move it; click/tap
     behaviour is unchanged: a press that barely moves falls through to the
     normal click handler (select / deselect / click destination), while a
     real drag that crosses the movement threshold takes over, shows a
     floating ghost of the piece under the pointer, highlights the square
     under the pointer (green = legal, red = not), and on release either
     executes the move, opens promotion, or keeps the piece selected.
     The click that inevitably follows a pointer release is swallowed for
     real drags so it cannot re-trigger selection toggling. */
  function boardSquareEl(r, c) {
    return boardEl.querySelector('.square[data-r="' + r + '"][data-c="' + c + '"]');
  }

  function squareFromClient(x, y) {
    const el = document.elementFromPoint(x, y);
    const sq = el && el.closest ? el.closest('.square') : null;
    if (sq && sq.dataset.r !== undefined) {
      const r = parseInt(sq.dataset.r, 10), c = parseInt(sq.dataset.c, 10);
      if (!isNaN(r) && !isNaN(c)) return { r, c, el: sq };
    }
    const rect = boardEl.getBoundingClientRect();
    if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return null;
    const rows = state.board.length, cols = state.board[0].length;
    const dc = Math.floor((x - rect.left) / rect.width * cols);
    const dr = Math.floor((y - rect.top) / rect.height * rows);
    const r = orientation === 'w' ? dr : rows - 1 - dr;
    const c = orientation === 'w' ? dc : cols - 1 - dc;
    return { r, c, el: boardSquareEl(r, c) };
  }

  function canDragFrom(r, c) {
    if (modMode || reviewing || gameOver || pendingPromo || moveAnimating) return false;
    if (r < 0 || c < 0 || r >= state.board.length || c >= state.board[0].length) return false;
    const premoving = premoveActiveTurn();
    if (modeEl.value === 'online' && (!onlineConnected || !onlineColor)) return false;
    if (isBotVsBot()) return false; // spectator mode
    if (modeEl.value === 'online' && !premoving && state.turn !== onlineColor) return false;
    if (isAiMode() && !premoving && state.turn !== humanColor()) return false;
    const p = state.board[r][c];
    const dragColor = premoving ? opponent(state.turn) : state.turn;
    return !!(p && p.color === dragColor);
  }

  function onBoardPointerDown(e) {
    suppressClickAfterDrag = false; // a fresh press supersedes any stale swallow flag
    if (dragState) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const sq = e.target && e.target.closest ? e.target.closest('.square') : null;
    if (!sq) return;
    const r = parseInt(sq.dataset.r, 10), c = parseInt(sq.dataset.c, 10);
    if (!canDragFrom(r, c)) return;
    dragState = {
      pointerId: e.pointerId, fromR: r, fromC: c,
      startX: e.clientX, startY: e.clientY,
      active: false, cancelled: false, moves: [],
      ghost: null, ghostW: 0, ghostH: 0, overEl: null
    };
  }

  function activateDrag(ds) {
    ds.active = true;
    const piece = state.board[ds.fromR][ds.fromC];
    selected = { r: ds.fromR, c: ds.fromC };
    ds.premove = premoveActiveTurn();
    ds.color = piece ? piece.color : state.turn;
    ds.moves = selectedMoves = selectionMovesFor(ds.color)
      .filter(m => m.from.r === ds.fromR && m.from.c === ds.fromC);
    if (!selectedMoves.length) selected = null;
    if (piece && piece.type === 'j') {
      const oppLast = state.lastMoveByColor && state.lastMoveByColor[opponent(piece.color)];
      const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king', m: 'miner', c: 'cheese', t: 'cat', s: 'soldier' };
      statusEl.textContent = !oppLast
        ? 'Jester: no opponent move to trace yet — it stays put until the opponent moves.'
        : 'Jester tracing the opponent\'s last move (' + (names[oppLast.effectiveType] || oppLast.effectiveType) + ')' +
          (selectedMoves.length ? ' — dots show its moves.' : ' — no legal moves from here.');
    }
    render();
    const fromSq = boardSquareEl(ds.fromR, ds.fromC);
    const src = fromSq && fromSq.querySelector('.piece');
    const rect = boardEl.getBoundingClientRect();
    const w = rect.width / state.board[0].length, h = rect.height / state.board.length;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.style.width = w + 'px';
    ghost.style.height = h + 'px';
    ghost.style.fontSize = (fromSq && getComputedStyle(fromSq).fontSize) || '';
    if (src) ghost.appendChild(src.cloneNode(true));
    document.body.appendChild(ghost);
    ds.ghost = ghost; ds.ghostW = w; ds.ghostH = h;
    if (fromSq) fromSq.classList.add('drag-source');
    boardWrapEl.classList.add('drag-active');
  }

  function updateDragHover(ds, x, y) {
    const hit = squareFromClient(x, y);
    const el = hit ? hit.el : null;
    if (ds.overEl && ds.overEl !== el) ds.overEl.classList.remove('drag-over', 'drag-invalid');
    ds.overEl = el;
    if (el && !(hit.r === ds.fromR && hit.c === ds.fromC)) {
      if (ds.moves.some(m => m.to.r === hit.r && m.to.c === hit.c)) el.classList.add('drag-over');
      else el.classList.add('drag-invalid');
    }
  }

  function onDragPointerMove(e) {
    const ds = dragState;
    if (!ds || e.pointerId !== ds.pointerId || ds.cancelled) return;
    if (!ds.active) {
      if (Math.hypot(e.clientX - ds.startX, e.clientY - ds.startY) < 7) return;
      activateDrag(ds);
    }
    if (ds.ghost) {
      ds.ghost.style.transform = 'translate(' + (e.clientX - ds.ghostW / 2) + 'px,' + (e.clientY - ds.ghostH / 2) + 'px) scale(1.08)';
    }
    updateDragHover(ds, e.clientX, e.clientY);
  }

  function cleanupDragVisuals(ds) {
    if (ds.ghost) { ds.ghost.remove(); ds.ghost = null; }
    if (ds.overEl) { ds.overEl.classList.remove('drag-over', 'drag-invalid'); ds.overEl = null; }
    const src = boardSquareEl(ds.fromR, ds.fromC);
    if (src) src.classList.remove('drag-source');
    boardWrapEl.classList.remove('drag-active');
  }

  function endDrag(e, cancelled) {
    const ds = dragState;
    if (!ds) return;
    if (e && e.pointerId !== undefined && e.pointerId !== ds.pointerId) return;
    dragState = null;
    cleanupDragVisuals(ds);
    if (!ds.active) return; // barely moved: the normal click flow owns this press
    suppressClickAfterDrag = true;
    if (cancelled || ds.cancelled) return;
    const hit = squareFromClient(e.clientX, e.clientY);
    if (!hit || (hit.r === ds.fromR && hit.c === ds.fromC)) return; // dropped back home / off board: stay selected
    const candidates = ds.moves.filter(m => m.to.r === hit.r && m.to.c === hit.c);
    if (!candidates.length) return; // illegal square: piece stays selected, dots remain
    if (ds.premove && state.turn !== ds.color) {
      setPremove({ r: ds.fromR, c: ds.fromC }, candidates[0]);
      return;
    }
    if (candidates[0].promotion) {
      suppressSlideAnim = true; // consumed by the executeMove after the modal choice
      pendingPromo = { from: { r: ds.fromR, c: ds.fromC }, to: { r: hit.r, c: hit.c }, color: state.turn };
      showPromoChoices(state.turn);
      return;
    }
    suppressSlideAnim = true;
    executeMove(candidates[0]);
  }

  function cancelActiveDrag() {
    const ds = dragState;
    if (!ds || !ds.active || ds.cancelled) return;
    ds.cancelled = true; // visuals go now; the eventual pointerup just swallows its click
    cleanupDragVisuals(ds);
  }

  function abortDrag() {
    if (dragState) { cleanupDragVisuals(dragState); dragState = null; }
    suppressSlideAnim = false;
    suppressClickAfterDrag = false;
  }

  function showPromoChoices(color) {
    promoChoices.innerHTML = '';
    for (const type of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn ' + color;
      btn.innerHTML = pieceIconHTML(type, color);
      btn.title = { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[type];
      btn.addEventListener('click', () => {
        const mv = generateLegalMoves(state, color).find(m =>
          m.from.r === pendingPromo.from.r && m.from.c === pendingPromo.from.c &&
          m.to.r === pendingPromo.to.r && m.to.c === pendingPromo.to.c &&
          m.promotion === type);
        if (mv) executeMove(mv);
      });
      promoChoices.appendChild(btn);
    }
    promoModal.hidden = false;
  }

  /* ---------- Mod (board edit) mode ---------- */

  function buildModPalette() {
    const names = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
    const labelNames = { k: 'King', j: 'Jester', c: 'Cheese', m: 'Miner', t: 'Cat', s: 'Soldier', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn' };
    modPaletteEl.innerHTML = '';
    for (const color of ['w', 'b']) {
      for (const type of ['k', 'j', 'c', 'm', 't', 's', 'q', 'r', 'b', 'n', 'p']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mod-tool ' + color;
        btn.innerHTML = pieceIconHTML(type, color);
        const lbl = document.createElement('span');
        lbl.className = 'mod-tool-label';
        lbl.textContent = labelNames[type];
        btn.appendChild(lbl);
        btn.title = type === 'j'
          ? (color === 'w' ? 'White' : 'Black') + ' Jester — traces the opponent\'s last move and moves like that piece'
          : type === 'c'
            ? (color === 'w' ? 'White' : 'Black') + ' Cheese — moves like a king, can never be captured'
            : type === 'm'
              ? (color === 'w' ? 'White' : 'Black') + ' Miner — moves like a rook up to 3 squares; explodes when captured, destroying the capturer (the king cannot capture it)'
              : type === 't'
                ? (color === 'w' ? 'White' : 'Black') + ' Cat — moves diagonally up to 3 squares; slips through friendly pieces (cannot land on them), blocked by enemy pieces'
                : type === 's'
                  ? (color === 'w' ? 'White' : 'Black') + ' Soldier — moves 1 square up/down/left/right and captures in those 4 directions; may also capture diagonally forward (up-left/up-right), but never moves diagonally otherwise'
            : (color === 'w' ? 'White ' : 'Black ') + names[type] + ' — click a square to place it';
        btn.dataset.kind = 'place';
        btn.dataset.type = type;
        btn.dataset.color = color;
        btn.addEventListener('click', () => {
          modTool = { kind: 'place', type, color };
          updateModPalette();
        });
        modPaletteEl.appendChild(btn);
      }
    }
    const eraser = document.createElement('button');
    eraser.type = 'button';
    eraser.className = 'mod-tool';
    eraser.textContent = '⌫';
    const eraseLbl = document.createElement('span');
    eraseLbl.className = 'mod-tool-label';
    eraseLbl.textContent = 'Erase';
    eraser.appendChild(eraseLbl);
    eraser.title = 'Eraser — click a square to delete its piece';
    eraser.dataset.kind = 'erase';
    eraser.addEventListener('click', () => {
      modTool = { kind: 'erase' };
      updateModPalette();
    });
    modPaletteEl.appendChild(eraser);
    updateModPalette();
  }

  function updateModPalette() {
    for (const btn of modPaletteEl.children) {
      const active = modTool.kind === 'erase'
        ? btn.dataset.kind === 'erase'
        : btn.dataset.kind === 'place' && btn.dataset.type === modTool.type && btn.dataset.color === modTool.color;
      btn.classList.toggle('selected-tool', active);
    }
  }

  // Piece Tools <-> Block Tool switch (tabs above the palette, or P / B keys).
  function updateModToolTabs() {
    const block = modActiveTool === 'block';
    modToolPieceBtn.classList.toggle('primary', !block);
    modToolBlockBtn.classList.toggle('primary', block);
    modToolPieceBtn.setAttribute('aria-pressed', String(!block));
    modToolBlockBtn.setAttribute('aria-pressed', String(block));
    modPaletteEl.hidden = block;
    modBlockHelpEl.hidden = !block;
  }

  function setModActiveTool(tool) {
    modActiveTool = tool;
    updateModToolTabs();
    if (modMode) {
      statusEl.textContent = tool === 'block'
        ? 'Block Tool — click a square to remove it, or a + outside the board to add one'
        : 'Mod mode — click a square to place / replace / delete';
    }
    render();
  }

  function modValidationError() {
    let whiteKings = 0, blackKings = 0;
    const vRows = state.board.length, vCols = state.board[0].length;
    for (let r = 0; r < vRows; r++) for (let c = 0; c < vCols; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      if (p.type === 'k') { if (p.color === 'w') whiteKings++; else blackKings++; }
      if (p.type === 'p' && (r === 0 || r === vRows - 1)) {
        return '⚠ Pawns cannot be placed on the first or last rank — move or delete them.';
      }
    }
    if (whiteKings !== 1) return '⚠ This position needs exactly one white king (♔) — found ' + whiteKings + '.';
    if (blackKings !== 1) return '⚠ This position needs exactly one black king (♚) — found ' + blackKings + '.';
    return null;
  }

  function updateModMsg() {
    const err = modValidationError();
    if (err) {
      modMsgEl.textContent = err;
      modMsgEl.className = 'mod-msg error';
      modContinueEl.disabled = true;
    } else {
      modMsgEl.textContent = '✓ Position is legal — press Continue Game to resume.';
      modMsgEl.className = 'mod-msg ok';
      modContinueEl.disabled = false;
    }
  }

  function applyBlockTool(r, c) {
    const rows = state.board.length, cols = state.board[0].length;
    if (r >= 0 && r < rows && c >= 0 && c < cols) {
      if (isBlockedIn(state.blocked, r, c)) {
        state.blocked[r][c] = false; // put the removed square back (empty)
        playSound('move');
      } else {
        state.blocked[r][c] = true; // remove the square (and any piece on it)
        if (state.board[r][c]) state.board[r][c] = null;
        playSound('capture');
      }
    } else {
      // Fringe "+" cell just outside the board: grow the board by one
      // row/column there (other new cells start removed). Capped so a stray
      // click spree cannot grow an unusable giant board.
      const newRows = rows + (r < 0 || r >= rows ? 1 : 0);
      const newCols = cols + (c < 0 || c >= cols ? 1 : 0);
      if (newRows > 16 || newCols > 16) {
        modMsgEl.textContent = '⚠ Board is already at the maximum size (16×16).';
        modMsgEl.className = 'mod-msg error';
        return;
      }
      if (expandBoardAt(state, r, c)) playSound('move');
    }
    refreshPieceTrackers(state); // a jester/king square may have been removed
    render();
    updateModMsg();
  }

  function applyModTool(r, c) {
    if (modActiveTool === 'block') { applyBlockTool(r, c); return; }
    const rows = state.board.length, cols = state.board[0].length;
    if (r < 0 || c < 0 || r >= rows || c >= cols) return;
    if (isBlockedIn(state.blocked, r, c)) {
      modMsgEl.textContent = '⬛ That square is removed — switch to the Block Tool, click it to add it back, then place a piece.';
      modMsgEl.className = 'mod-msg error';
      return;
    }
    if (modTool.kind === 'erase') {
      if (state.board[r][c]) playSound('capture');
      state.board[r][c] = null;
    } else {
      state.board[r][c] = { type: modTool.type, color: modTool.color };
      playSound('move');
    }
    refreshPieceTrackers(state);
    render();
    updateModMsg();
  }

  function deriveCastlingRights(board) {
    if (board.length !== 8 || board[0].length !== 8) {
      return { wK: false, wQ: false, bK: false, bQ: false }; // castling is 8x8-only
    }
    const is = (r, c, t, col) => {
      const p = board[r][c];
      return p && p.type === t && p.color === col;
    };
    return {
      wK: is(7, 4, 'k', 'w') && is(7, 7, 'r', 'w'),
      wQ: is(7, 4, 'k', 'w') && is(7, 0, 'r', 'w'),
      bK: is(0, 4, 'k', 'b') && is(0, 7, 'r', 'b'),
      bQ: is(0, 4, 'k', 'b') && is(0, 0, 'r', 'b')
    };
  }

  function adjustCapturedForEdits(beforeBoard, afterBoard) {
    const count = (b, color, type) => {
      let n = 0;
      for (let r = 0; r < b.length; r++) for (let c = 0; c < b[r].length; c++) {
        const p = b[r][c];
        if (p && p.color === color && p.type === type) n++;
      }
      return n;
    };
    for (const color of ['w', 'b']) {
      for (const type of ['p', 'n', 'b', 'r', 'q', 'j', 'c', 'm', 't', 's']) {
        const diff = count(beforeBoard, color, type) - count(afterBoard, color, type);
        const target = capturedBy[opponent(color)];
        if (diff > 0) {
          for (let i = 0; i < diff; i++) target.push({ type, color });
        } else if (diff < 0) {
          for (let i = 0; i < -diff; i++) {
            const idx = target.findIndex(p => p.type === type && p.color === color);
            if (idx >= 0) target.splice(idx, 1);
          }
        }
      }
    }
  }

  function exitModMode() {
    modMode = false;
    boardWrapEl.classList.remove('block-active');
    modPanelEl.hidden = true;
    modToggleEl.textContent = '✎ Mod';
    modToggleEl.classList.remove('primary');
    gameOver = false;
    selected = null;
    selectedMoves = [];
  }

  function enterModMode() {
    aiToken++; // stop any pending computer move while editing
    cancelMoveAnimation();
    stopCheckmateAnimation();
    clearCheeseGuideArrow();
    pendingPromo = null;
    promoModal.hidden = true;
    modSnapshot = {
      state: cloneState(state),
      lastMove: lastMove ? { from: { ...lastMove.from }, to: { ...lastMove.to } } : null,
      capturedBy: {
        w: capturedBy.w.map(p => ({ ...p })),
        b: capturedBy.b.map(p => ({ ...p }))
      }
    };
    modMode = true;
    modActiveTool = 'piece';
    updateModToolTabs();
    selected = null;
    selectedMoves = [];
    modTurnEl.value = state.turn;
    modPanelEl.hidden = false;
    modToggleEl.textContent = '▶ Continue Game';
    modToggleEl.classList.add('primary');
    statusEl.classList.remove('check', 'over', 'checkmate');
    statusEl.textContent = 'Mod mode — click a square to place / replace / delete';
    resultEl.hidden = true;
    resultEl.classList.remove('checkmate-result');
    updateModPalette();
    updateModMsg();
    render();
  }

  function cancelModMode() {
    if (!modMode || !modSnapshot) return;
    state = modSnapshot.state;
    lastMove = modSnapshot.lastMove;
    capturedBy = modSnapshot.capturedBy;
    modSnapshot = null;
    exitModMode();
    render();
    updateStatus(null);
    maybeAiMove();
  }

  function continueFromMod() {
    if (!modMode || !modSnapshot) return;
    if (modValidationError()) { updateModMsg(); return; }

    const before = modSnapshot.state;
    const changed = JSON.stringify(before.board) !== JSON.stringify(state.board) ||
      JSON.stringify(before.blocked || null) !== JSON.stringify(state.blocked || null) ||
      before.turn !== modTurnEl.value;

    if (changed) {
      adjustCapturedForEdits(before.board, state.board);
      // One undoable history entry for the whole edit session.
      history.push({
        prevState: before,
        prevLastMove: modSnapshot.lastMove,
        san: '✎ edited',
        capturedPiece: null,
        mover: opponent(modTurnEl.value),
        prevCapturedBy: modSnapshot.capturedBy
      });
      state.turn = modTurnEl.value;
      state.castling = deriveCastlingRights(state.board);
      state.enPassant = null;
      state.halfmove = 0;
      lastMove = null;
    }
    modSnapshot = null;
    exitModMode();
    render();
    updateStatus(null);
    maybeAiMove();
  }

  function toggleModMode() {
    if (reviewing) return; // finish the review preview first
    if (modMode) continueFromMod();
    else enterModMode();
  }

  function newGame() {
    aiToken++;
    reviewToken++;
    reviewing = false;
    reviewLive = null;
    reviewEntries = null;
    reviewCursor = -1;
    reviewHighlight = null;
    reviewPanelEl.hidden = true;
    reviewCloseBtn.hidden = true;
    if (modeEl.value !== 'online' && onlineSock) teardownOnlineSocket();
    cancelMoveAnimation();
    abortDrag();
    stopCheckmateAnimation();
    modSnapshot = null;
    exitModMode();
    state = createInitialState();
    history = [];
    capturedBy = { w: [], b: [] };
    selected = null;
    selectedMoves = [];
    selectedWasPremove = false;
    premove = null;
    lastMove = null;
    pendingPromo = null;
    promoModal.hidden = true;
    resultEl.hidden = true;
    gameOver = false;
    orientation = modeEl.value === 'online' ? (onlineColor || 'w') : (isAiMode() ? humanColor() : 'w');
    botPaused = false;
    updateBotPauseButton();
    const watchingBots = isBotVsBot();
    difficultyField.style.display = isAiMode() ? '' : 'none';
    playerColorFieldEl.style.display = (modeEl.value === 'online' || watchingBots) ? 'none' : '';
    whiteBotFieldEl.hidden = blackBotFieldEl.hidden = !watchingBots;
    whiteBotFieldEl.style.display = blackBotFieldEl.style.display = watchingBots ? '' : 'none';
    botWatchControlsEl.hidden = !watchingBots;
    onlinePanelEl.hidden = modeEl.value !== 'online';
    // Local-only actions would desync an online game, so lock them while online.
    newGameBtn.disabled = undoBtn.disabled = modToggleEl.disabled = cheeseGuideBtn.disabled = (modeEl.value === 'online');
    settingCheeseGuideEl.disabled = (modeEl.value === 'online'); // no engine help vs a human opponent
    if (watchingBots) undoBtn.disabled = true; // spectators cannot take moves back
    render();
    updateStatus(null);
    maybeAiMove();
  }

  function undo() {
    if (isBotVsBot()) return; // spectators cannot take bot moves back
    if (modMode || history.length === 0) return; // finish or cancel the edit first
    aiToken++;
    cancelMoveAnimation();
    stopCheckmateAnimation();
    pendingPromo = null;
    promoModal.hidden = true;
    selected = null;
    selectedMoves = [];
    selectedWasPremove = false;
    premove = null;
    reviewToken++;
    reviewing = false;
    reviewLive = null;
    reviewEntries = null;
    reviewCursor = -1;
    reviewHighlight = null;
    reviewPanelEl.hidden = true;

    const steps = isAiMode() ? Math.min(2, history.length) : 1;
    for (let i = 0; i < steps; i++) {
      const entry = history.pop();
      if (entry.prevCapturedBy) {
        capturedBy = {
          w: entry.prevCapturedBy.w.map(p => ({ ...p })),
          b: entry.prevCapturedBy.b.map(p => ({ ...p }))
        };
      }
      if (entry.capturedPiece) {
        const list = capturedBy[entry.mover];
        const idx = list.findIndex(p => p.type === entry.capturedPiece.type && p.color === entry.capturedPiece.color);
        if (idx >= 0) list.splice(idx, 1);
      }
      if (entry.explodedPiece) {
        const list = capturedBy[opponent(entry.mover)];
        const idx = list.findIndex(p => p.type === entry.explodedPiece.type && p.color === entry.explodedPiece.color);
        if (idx >= 0) list.splice(idx, 1);
      }
      state = entry.prevState;
      lastMove = entry.prevLastMove;
    }
    gameOver = false;
    resultEl.hidden = true;
    render();
    updateStatus(null);
    // If undoing left the computer to move (human was Black), let it reply.
    maybeAiMove();
  }

  boardEl.addEventListener('click', (e) => {
    const sq = e.target.closest('.square');
    if (!sq) return;
    onSquareClick(parseInt(sq.dataset.r, 10), parseInt(sq.dataset.c, 10));
  });

  // Drag & drop wiring. The capture-phase click swallow must be registered
  // on boardEl so it intercepts the post-drag click before the handler above.
  boardEl.addEventListener('click', (e) => {
    if (suppressClickAfterDrag) {
      suppressClickAfterDrag = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
  boardEl.addEventListener('pointerdown', onBoardPointerDown);
  window.addEventListener('pointermove', onDragPointerMove);
  window.addEventListener('pointerup', (e) => endDrag(e, false));
  window.addEventListener('pointercancel', (e) => endDrag(e, true));
  window.addEventListener('blur', cancelActiveDrag);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancelActiveDrag(); });

  document.getElementById('new-game').addEventListener('click', newGame);
  modToggleEl.addEventListener('click', toggleModMode);
  cheeseGuideBtn.addEventListener('click', () => setCheeseGuide(!cheeseGuideOn));
  function resetSettings() {
    soundEl.checked = true;
    saveSetting('cheesy-sound', '1');
    colorMode = 'dark';
    applyColorMode();
    boardThemeIdx = 0;
    applyBoardTheme();
    pieceSize = 'normal';
    applyPieceSize();
    showCoordinates = true;
    applyCoordinates();
    moveAnimationsOn = true;
    applyMoveAnimations();
    premovesOn = true;
    applyPremoves();
    setCheeseGuide(false);
    settingsMsgEl.textContent = 'Settings reset to defaults.';
  }
  // Settings open as a popup over the page (the .modal overlay); close via
  // the ✕ / Done buttons, clicking the backdrop, or pressing Escape.
  function openSettings() {
    settingsPanelEl.hidden = false;
    settingsToggleEl.setAttribute('aria-expanded', 'true');
    settingsCloseBtn.focus();
  }
  function closeSettings() {
    if (settingsPanelEl.hidden) return;
    settingsPanelEl.hidden = true;
    settingsToggleEl.setAttribute('aria-expanded', 'false');
    settingsToggleEl.focus();
  }
  settingsToggleEl.addEventListener('click', openSettings);
  settingsCloseBtn.addEventListener('click', closeSettings);
  settingsDoneBtn.addEventListener('click', closeSettings);
  settingsPanelEl.addEventListener('click', (e) => {
    if (e.target === settingsPanelEl) closeSettings(); // clicked outside the card
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !settingsPanelEl.hidden) closeSettings();
  });
  soundEl.addEventListener('change', () => {
    saveSetting('cheesy-sound', soundEl.checked ? '1' : '0');
  });
  settingCheeseGuideEl.addEventListener('change', () => setCheeseGuide(settingCheeseGuideEl.checked));
  settingCoordinatesEl.addEventListener('change', () => {
    showCoordinates = settingCoordinatesEl.checked;
    applyCoordinates();
  });
  settingAnimationsEl.addEventListener('change', () => {
    moveAnimationsOn = settingAnimationsEl.checked;
    applyMoveAnimations();
  });
  settingPremoveEl.addEventListener('change', () => {
    premovesOn = settingPremoveEl.checked;
    applyPremoves();
    if (!premovesOn && premove) { // turning premoves off drops any queued premove
      premove = null;
      render();
    }
  });
  settingBackgroundEl.addEventListener('change', () => {
    colorMode = settingBackgroundEl.value === 'light' ? 'light' : 'dark';
    applyColorMode();
  });
  settingBoardThemeEl.addEventListener('change', () => {
    const idx = BOARD_THEMES.findIndex(t => t.id === settingBoardThemeEl.value);
    if (idx >= 0) { boardThemeIdx = idx; applyBoardTheme(); }
  });
  settingPieceSizeEl.addEventListener('change', () => {
    pieceSize = settingPieceSizeEl.value;
    applyPieceSize();
  });
  settingsResetBtn.addEventListener('click', resetSettings);
  botPauseBtn.addEventListener('click', () => {
    botPaused = !botPaused;
    updateBotPauseButton();
    if (botPaused) {
      aiToken++; // cancel the bot move already scheduled
      restoreStatusText();
    } else {
      maybeAiMove();
    }
  });
  modContinueEl.addEventListener('click', continueFromMod);
  document.getElementById('mod-cancel').addEventListener('click', cancelModMode);
  modToolPieceBtn.addEventListener('click', () => setModActiveTool('piece'));
  modToolBlockBtn.addEventListener('click', () => setModActiveTool('block'));
  document.addEventListener('keydown', (e) => {
    if (!modMode || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const key = e.key.toLowerCase();
    if (key === 'b') setModActiveTool('block');
    else if (key === 'p') setModActiveTool('piece');
  });
  boardEl.addEventListener('contextmenu', (e) => {
    if (!modMode) return;
    const sq = e.target.closest('.square');
    if (!sq) return;
    e.preventDefault();
    const r = parseInt(sq.dataset.r, 10), c = parseInt(sq.dataset.c, 10);
    if (modActiveTool === 'block') { applyBlockTool(r, c); return; }
    if (r < 0 || c < 0 || r >= state.board.length || c >= state.board[0].length) return;
    if (state.board[r][c]) { playSound('capture'); state.board[r][c] = null; }
    refreshPieceTrackers(state);
    render();
    updateModMsg();
  });
  document.getElementById('checkmate-new-game').addEventListener('click', () => {
    if (modeEl.value === 'online') return; // resetting here would desync the match
    newGame();
  });
  onlinePlayBtn.addEventListener('click', playOnline);
  onlineCancelBtn.addEventListener('click', cancelMatchmaking);
  onlineLeaveBtn.addEventListener('click', leaveOnline);
  reviewToggleBtn.addEventListener('click', () => {
    if (!reviewPanelEl.hidden) {
      reviewPanelEl.hidden = true;
      exitPreview();
      return;
    }
    reviewPanelEl.hidden = false;
    if (!reviewEntries) runReview();
  });
  reviewCloseBtn.addEventListener('click', () => exitPreview());
  reviewFirstBtn.addEventListener('click', () => reviewGoTo(0));
  reviewLastBtn.addEventListener('click', () => reviewGoTo(reviewEntries ? reviewEntries.length - 1 : -1));
  reviewPrevBtn.addEventListener('click', () => {
    if (!reviewEntries || !reviewEntries.length) return;
    reviewGoTo(reviewCursor < 0 ? reviewEntries.length - 1 : reviewCursor - 1);
  });
  reviewNextBtn.addEventListener('click', () => {
    if (!reviewEntries || !reviewEntries.length || reviewCursor < 0) return;
    if (reviewCursor + 1 >= reviewEntries.length) exitPreview();
    else reviewGoTo(reviewCursor + 1);
  });
  document.addEventListener('keydown', (e) => {
    if (reviewPanelEl.hidden || !reviewEntries || !reviewEntries.length) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); reviewNextBtn.click(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); reviewPrevBtn.click(); }
    else if (e.key === 'Home') { e.preventDefault(); reviewGoTo(0); }
    else if (e.key === 'End') { e.preventDefault(); exitPreview(); }
  });
  checkmateOverlay.addEventListener('click', (e) => {
    // Clicking outside the card dismisses it so the final position can be inspected.
    if (e.target === checkmateOverlay) checkmateOverlay.hidden = true;
  });
  document.getElementById('undo').addEventListener('click', undo);
  document.getElementById('flip').addEventListener('click', () => {
    orientation = opponent(orientation);
    render();
  });
  modeEl.addEventListener('change', () => {
    if (modeEl.value !== 'online') teardownOnlineSocket();
    newGame();
    if (modeEl.value === 'online' && !onlineQueueing && !onlineConnected) {
      setOnlineStatus('Not connected. Press Play Online to find an opponent.');
      statusEl.textContent = 'Press Play Online to find an opponent';
    }
  });
  playerColorEl.addEventListener('change', newGame);
  // Changing difficulty applies to the computer's next move, no restart needed.
  promoModal.addEventListener('click', (e) => {
    if (e.target === promoModal) {
      pendingPromo = null;
      promoModal.hidden = true;
      render();
    }
  });

  /* ---------- Feedback & piece ideas (bottom of the panel) ----------
     Entries are shared through the game server (GET/POST /api/feedback in
     server.js) so players can read what others think and see suggested
     pieces. When the page is not served by that server (e.g. opened as a
     file), submissions are kept in this browser's localStorage instead. */
  const FEEDBACK_LOCAL_KEY = 'cheesy-feedback';
  let feedbackEntries = []; // newest first; server entries plus local-only ones

  function loadLocalFeedback() {
    try {
      const parsed = JSON.parse(localStorage.getItem(FEEDBACK_LOCAL_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }
  function saveLocalFeedback(list) {
    try { localStorage.setItem(FEEDBACK_LOCAL_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ }
  }
  function feedbackTypeLabel(type) {
    return type === 'idea' ? '♞ Piece idea' : type === 'bug' ? '🐛 Bug report' : '💬 Feedback';
  }
  function renderFeedback() {
    feedbackListEl.innerHTML = '';
    if (feedbackEntries.length === 0) {
      const p = document.createElement('p');
      p.className = 'feedback-empty';
      p.textContent = 'No feedback yet — be the first to share yours, or suggest a new chess piece!';
      feedbackListEl.appendChild(p);
      return;
    }
    for (const entry of feedbackEntries) {
      const card = document.createElement('div');
      card.className = 'feedback-entry';
      const head = document.createElement('div');
      head.className = 'feedback-head';
      const typeSpan = document.createElement('span');
      typeSpan.className = 'feedback-type';
      typeSpan.textContent = feedbackTypeLabel(entry.type);
      head.appendChild(typeSpan);
      const nameSpan = document.createElement('span');
      nameSpan.textContent = entry.name || 'Anonymous';
      head.appendChild(nameSpan);
      const rating = parseInt(entry.rating, 10) || 0;
      if (rating > 0) {
        const stars = document.createElement('span');
        stars.className = 'feedback-stars';
        stars.textContent = '★'.repeat(rating) + '☆'.repeat(5 - rating);
        head.appendChild(stars);
      }
      if (entry.ts) {
        const time = document.createElement('span');
        time.textContent = new Date(entry.ts).toLocaleString();
        head.appendChild(time);
      }
      if (typeof entry.id === 'string' && entry.id.startsWith('local-')) {
        const localSpan = document.createElement('span');
        localSpan.textContent = '(this device)';
        head.appendChild(localSpan);
      }
      card.appendChild(head);
      const msg = document.createElement('p');
      msg.textContent = entry.message || ''; // textContent, never innerHTML: entries come from other players
      card.appendChild(msg);
      feedbackListEl.appendChild(card);
    }
  }
  function sortFeedbackNewestFirst(list) {
    return list.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
  }
  async function refreshFeedback() {
    feedbackEntries = sortFeedbackNewestFirst(loadLocalFeedback());
    renderFeedback();
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
      feedbackNoteEl.textContent = 'Showing entries saved in this browser only — open the game via node server.js to share feedback with everyone.';
      return;
    }
    try {
      const resp = await fetch('/api/feedback', { headers: { Accept: 'application/json' } });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const serverEntries = Array.isArray(data.feedback) ? data.feedback : [];
      const serverIds = new Set(serverEntries.map(e => e.id));
      const localOnly = loadLocalFeedback().filter(e => !serverIds.has(e.id));
      feedbackEntries = sortFeedbackNewestFirst([...serverEntries, ...localOnly]);
      renderFeedback();
      feedbackNoteEl.textContent = 'Showing feedback shared with everyone using this server.';
    } catch (e) {
      feedbackNoteEl.textContent = 'Feedback server unavailable — showing entries saved in this browser only.';
    }
  }
  function updateFeedbackPrompts() {
    const type = feedbackTypeEl.value;
    const prompts = {
      feedback: ['Your feedback', 'What do you think of the game?'],
      idea: ['Your piece idea', 'Describe your piece — how does it move and capture, and what makes it special?'],
      bug: ['Describe the bug', 'What happened, and what did you expect to happen?']
    };
    const [label, placeholder] = prompts[type] || prompts.feedback;
    feedbackMessageLabelEl.textContent = label;
    feedbackMessageEl.placeholder = placeholder;
    feedbackRatingFieldEl.style.display = type === 'feedback' ? '' : 'none';
  }
  feedbackToggleEl.addEventListener('click', () => {
    feedbackPanelEl.hidden = !feedbackPanelEl.hidden;
    feedbackToggleEl.setAttribute('aria-expanded', String(!feedbackPanelEl.hidden));
    if (!feedbackPanelEl.hidden) refreshFeedback();
  });
  feedbackTypeEl.addEventListener('change', updateFeedbackPrompts);
  feedbackFormEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = feedbackMessageEl.value.trim();
    if (!message) {
      feedbackMsgEl.className = 'mod-msg error';
      feedbackMsgEl.textContent = 'Please write a message first.';
      return;
    }
    const entry = {
      name: feedbackNameEl.value.trim() || 'Anonymous',
      type: feedbackTypeEl.value,
      rating: feedbackTypeEl.value === 'feedback' ? (parseInt(feedbackRatingEl.value, 10) || 0) : 0,
      message
    };
    feedbackMsgEl.className = 'mod-msg';
    feedbackMsgEl.textContent = 'Sending…';
    let sentToServer = false;
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const resp = await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry)
        });
        sentToServer = resp.ok;
      } catch (err) { /* fall through to local saving */ }
    }
    if (sentToServer) {
      feedbackMsgEl.className = 'mod-msg ok';
      feedbackMsgEl.textContent = 'Thanks! Your entry is now visible below.';
      await refreshFeedback();
    } else {
      const localEntry = { ...entry, id: 'local-' + Date.now().toString(36), ts: Date.now() };
      saveLocalFeedback([localEntry, ...loadLocalFeedback()].slice(0, 100));
      feedbackEntries = sortFeedbackNewestFirst([localEntry, ...feedbackEntries]);
      renderFeedback();
      feedbackMsgEl.className = 'mod-msg ok';
      feedbackMsgEl.textContent = 'Saved in this browser only — the feedback server is not reachable right now.';
    }
    feedbackFormEl.reset();
    updateFeedbackPrompts();
  });

  buildModPalette();
  updateCheeseGuideButton();
  updateOnlineButtons();
  updateFeedbackPrompts();
  refreshFeedback();
  newGame();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createInitialState, cloneState, cloneMove, generateLegalMoves,
    generatePseudoMoves, applyMove, isInCheck, isSquareAttacked,
    gameStatus, toSAN, findBestMove, findBestMoveIterative, findBestMoveWithInfo,
    formatGuideScore, uciLineToSAN, guideArrowGeometry, makeMove, unmakeMove, generateLegalMovesInPlace, isEndgamePosition,
    cheeseGuidePlan, evaluate, perft, squareName, boardToFEN
  };
}
