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
  j: Array.from({ length: 8 }, () => Array(8).fill(0)), // jester has no home squares
  c: Array.from({ length: 8 }, () => Array(8).fill(0)), // cheese likewise
  m: Array.from({ length: 8 }, () => Array(8).fill(0)), // miner likewise
  t: Array.from({ length: 8 }, () => Array(8).fill(0)), // cat likewise
  s: Array.from({ length: 8 }, () => Array(8).fill(0))  // soldier likewise
};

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
    lastMoveByColor: { w: null, b: null }
  };
}

function cloneState(state) {
  return {
    board: state.board.map(row => row.map(p => (p ? { type: p.type, color: p.color } : null))),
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

function isSquareAttacked(board, r, c, byColor, state) {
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
      for (let jr = 0; jr < board.length; jr++) for (let jc = 0; jc < board[jr].length; jc++) {
        const jp = board[jr][jc];
        if (!jp || jp.type !== 'j' || jp.color !== byColor) continue;
        const dr = r - jr, dc = c - jc;
        if (pat === 'p') {
          if (dr === (byColor === 'w' ? -1 : 1) && Math.abs(dc) === 1) return true;
        } else if (pat === 'n') {
          if ((Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2)) return true;
        } else if (pat === 'k') {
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
  const k = findKing(state.board, color);
  return k ? isSquareAttacked(state.board, k.r, k.c, opponent(color), state) : false;
}

// King safety right after `color` moves: jester attacks are evaluated with
// the pattern the jester had BEFORE this move (from prevState), because that
// is how the jester attacks during this turn. (In the resulting state its
// pattern has already changed to trace the move just made — using that would
// let a king walk out of a knight-pattern check by simply moving.)
function isInCheckAfterMove(next, color, prevState) {
  const k = findKing(next.board, color);
  return k ? isSquareAttacked(next.board, k.r, k.c, opponent(color), prevState) : false;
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
      } else if (target === 'n' || target === 'k') {
        // King pattern is a single step only — a jester never castles.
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

  state.turn = opponent(state.turn);
  return move;
}

function generateLegalMoves(state, color) {
  const legal = [];
  for (const move of generatePseudoMoves(state, color)) {
    // Cheese can never be captured, and the enemy king can never be captured
    // either: any move landing on an enemy cheese or king is illegal for
    // every piece (pawns, sliders, knights, jesters tracing any pattern...).
    // (Normal play never reaches king captures because checkmate ends the
    // game first, but modded/fairy positions otherwise allowed them.)
    const destPiece = state.board[move.to.r][move.to.c];
    if (destPiece && destPiece.color !== color && (destPiece.type === 'c' || destPiece.type === 'k')) continue;
    // A king may never capture a miner (it would explode and destroy the
    // capturer — the king is exempt). Every other piece may capture it.
    if (destPiece && destPiece.color !== color && destPiece.type === 'm' &&
        move.piece && move.piece.type === 'k') continue;
    if (move.isCastle) {
      const enemy = opponent(color);
      const passingC = move.isCastle === 'K' ? 5 : 3;
      if (isSquareAttacked(state.board, move.from.r, move.from.c, enemy, state) ||
          isSquareAttacked(state.board, move.from.r, passingC, enemy, state)) continue;
    }
    const next = cloneState(state);
    applyMove(next, cloneMove(move));
    if (!isInCheckAfterMove(next, color, state)) legal.push(move);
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
    score += p.color === 'w' ? v : -v;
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

function orderMoves(state, moves) {
  return moves
    .map(m => {
      const victim = m.isEnPassant ? VALUES.p : (state.board[m.to.r][m.to.c] ? VALUES[state.board[m.to.r][m.to.c].type] : 0);
      const attacker = VALUES[(m.piece || state.board[m.from.r][m.from.c]).type];
      let s = victim * 10 - attacker / 10;
      if (m.promotion === 'q') s += 9000;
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
  checkSearchDeadline();
  const moves = generateLegalMoves(state, state.turn);
  if (moves.length === 0) {
    if (isInCheck(state, state.turn)) {
      // Ply-adjusted like the main search, so a faster mate always outranks
      // a slower one instead of tying with it at exactly MATE_SCORE.
      const mate = MATE_SCORE - (ply || 0);
      return state.turn === 'w' ? -mate : mate;
    }
    return 0; // stalemate
  }
  if (state.halfmove >= 100) return 0; // fifty-move rule
  const standPat = evaluate(state);
  const captures = orderMoves(state, moves.filter(m =>
    m.isEnPassant || m.promotion || state.board[m.to.r][m.to.c]));
  if (state.turn === 'w') {
    let best = standPat;
    if (best >= beta) return best;
    alpha = Math.max(alpha, best);
    for (const m of captures) {
      const next = cloneState(state);
      applyMove(next, cloneMove(m));
      best = Math.max(best, qsearch(next, alpha, beta, (ply || 0) + 1));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let best = standPat;
  if (best <= alpha) return best;
  beta = Math.min(beta, best);
  for (const m of captures) {
    const next = cloneState(state);
    applyMove(next, cloneMove(m));
    best = Math.min(best, qsearch(next, alpha, beta, (ply || 0) + 1));
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

function search(state, depth, alpha, beta, ply) {
  checkSearchDeadline();
  if (depth === 0) return qsearch(state, alpha, beta, ply);
  const moves = generateLegalMoves(state, state.turn);
  if (moves.length === 0) {
    if (isInCheck(state, state.turn)) {
      return state.turn === 'w' ? -MATE_SCORE + ply : MATE_SCORE - ply; // mated side loses
    }
    return 0; // stalemate
  }
  if (state.halfmove >= 100) return 0; // fifty-move rule: a won game left too long is drawn
  const ordered = orderMoves(state, moves);
  if (state.turn === 'w') {
    let best = -Infinity;
    for (const m of ordered) {
      const next = cloneState(state);
      applyMove(next, cloneMove(m));
      best = Math.max(best, search(next, depth - 1, alpha, beta, ply + 1));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of ordered) {
      const next = cloneState(state);
      applyMove(next, cloneMove(m));
      best = Math.min(best, search(next, depth - 1, alpha, beta, ply + 1));
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }
}

function findBestMove(state, depth, opts) {
  const blunderChance = (opts && opts.chance) || 0;   // Elo bots: chance to play a sub-optimal move
  const blunderWindow = (opts && opts.window) || 0;   // ...chosen among moves within this many centipawns of best
  const moves = orderMoves(state, generateLegalMoves(state, state.turn));
  if (moves.length === 0) return null;
  const maximizing = state.turn === 'w';
  let bestScore = maximizing ? -Infinity : Infinity;
  let bestMoves = [];
  let alpha = -Infinity, beta = Infinity;
  for (const m of moves) {
    const next = cloneState(state);
    applyMove(next, cloneMove(m));
    const score = search(next, depth - 1, alpha, beta, 1);
    const better = maximizing ? score > bestScore : score < bestScore;
    if (better) { bestScore = score; bestMoves = [m]; }
    else if (score === bestScore) bestMoves.push(m);
    if (maximizing) alpha = Math.max(alpha, score); else beta = Math.min(beta, score);
  }
  // Elo bots: weaker bots sometimes pick a sub-optimal move (within the
  // bot's centipawn window of best, scored at this bot's search depth) so
  // they feel beatable/human. Stronger bots blunder rarely and narrowly.
  if (blunderChance > 0 && blunderWindow > 0 && moves.length > 1 && Math.random() < blunderChance) {
    const scored = moves.map(m => {
      const next = cloneState(state);
      applyMove(next, cloneMove(m));
      return { m, s: search(next, depth - 1, -Infinity, Infinity, 1) };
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

// Search plan for the offline Cheese Guide: the middlegame keeps the plain
// depth-3 search; an endgame gets iterative deepening under a time budget,
// so it searches as deep as the position allows without freezing the page
// on high-branching positions (where a fixed deep search would take seconds).
function cheeseGuidePlan(state) {
  if (!isEndgamePosition(state)) return { maxDepth: 3, timeLimitMs: 0 };
  const { pieces } = positionStats(state);
  const maxDepth = pieces <= 6 ? 9 : pieces <= 10 ? 7 : pieces <= 16 ? 6 : 5;
  return { maxDepth, timeLimitMs: 400 };
}

// Iterative deepening with a wall-clock budget: searches depth 3, 4, 5, ...
// (previous best move first, which also sharpens alpha-beta pruning) and
// keeps the result of the last depth that finished within the budget. A
// depth that runs over time is abandoned mid-search and discarded.
function findBestMoveIterative(state, opts) {
  const maxDepth = (opts && opts.maxDepth) || 6;
  const timeLimitMs = (opts && opts.timeLimitMs) || 400;
  const moves = orderMoves(state, generateLegalMoves(state, state.turn));
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];
  const maximizing = state.turn === 'w';
  let bestMove = moves[0];
  let ordered = moves;
  const deadline = Date.now() + timeLimitMs;
  searchDeadline = deadline;
  searchNodeCount = 0;
  try {
    for (let depth = 3; depth <= maxDepth; depth++) {
      let bestScore = maximizing ? -Infinity : Infinity;
      let bestMoves = [];
      let alpha = -Infinity, beta = Infinity;
      for (const m of ordered) {
        const next = cloneState(state);
        applyMove(next, cloneMove(m));
        const score = search(next, depth - 1, alpha, beta, 1);
        if (maximizing ? score > bestScore : score < bestScore) { bestScore = score; bestMoves = [m]; }
        else if (score === bestScore) bestMoves.push(m);
        if (maximizing) alpha = Math.max(alpha, score); else beta = Math.min(beta, score);
      }
      bestMove = bestMoves[Math.floor(Math.random() * bestMoves.length)];
      ordered = [bestMove, ...moves.filter(m => m !== bestMove)];
      if (Math.abs(bestScore) >= MATE_SCORE - 1000) break; // forced mate: deeper search adds nothing
      if (Date.now() >= deadline) break;
    }
  } catch (e) {
    if (e !== SEARCH_TIMEOUT) throw e; // keep bestMove from the last completed depth
  } finally {
    searchDeadline = null;
  }
  return bestMove;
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
  const boardThemeBtn = document.getElementById('board-theme');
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
  const onlineRoomLineEl = document.getElementById('online-room-line');
  const onlineRoomEl = document.getElementById('online-room');
  const onlineCodeEl = document.getElementById('online-code');
  const onlineCreateBtn = document.getElementById('online-create');
  const onlineJoinBtn = document.getElementById('online-join');
  const onlineLeaveBtn = document.getElementById('online-leave');
  const cheeseGuideBtn = document.getElementById('cheese-guide-toggle');
  const cheeseGuideSvg = document.getElementById('cheese-guide-arrow');
  const cheeseGuidePath = document.getElementById('cheese-guide-path');
  const cheeseGuidePathUnder = document.getElementById('cheese-guide-path-under');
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

  // Board color themes, cycled by the Board button (choice persisted).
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
    boardThemeBtn.textContent = '🎨 Board: ' + theme.label;
    boardThemeBtn.title = 'Board colors: ' + theme.label + ' — click to cycle (Normal → Black & White → Yellow Light → Cyan / White / Blue)';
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
  let onlineColor = null;      // 'w' (host) or 'b' (guest) once a room starts
  let onlineRoom = null;
  let onlineConnected = false; // true only while a 2-player room is live
  let receivingRemote = false; // suppresses re-broadcasting a received move
  let pendingOnlineAction = null;
  let cheeseGuideOn = false;
  try { cheeseGuideOn = (localStorage.getItem('cheesy-cheese-guide') || localStorage.getItem('cheesy-guide')) === '1'; } catch (e) { /* ignore */ }
  let cheeseGuideToken = 0; // invalidates stale async Stockfish requests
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
    const turnKing = findKing(state.board, state.turn);
    const turnInCheck = isInCheck(state, state.turn);
    // Side to move is checkmated if in check with no legal moves — drives the
    // board shake, the fallen king, and the pulsing square (see style.css).
    const mateLoser = (!modMode && turnInCheck && generateLegalMoves(state, state.turn).length === 0)
      ? state.turn : null;
    boardWrapEl.classList.toggle('is-checkmate', !!mateLoser);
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
          } else if (mateLoser && lastMove && lastMove.to.r === r && lastMove.to.c === c) {
            span.classList.add('mate-piece');
          }
          sq.appendChild(span);
          const selectable = isBotVsBot()
            ? false // spectators watch; neither side is theirs to move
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
  }

  /* ---------- Cheese Guide (best-move arrow) ---------- */

  function updateCheeseGuideButton() {
    cheeseGuideBtn.textContent = cheeseGuideOn ? '💡 Cheese Guide: On' : '💡 Cheese Guide: Off';
    cheeseGuideBtn.setAttribute('aria-pressed', String(cheeseGuideOn));
    cheeseGuideBtn.classList.toggle('primary', cheeseGuideOn);
  }

  function clearCheeseGuideArrow() {
    // NOTE: toggling a class, not the `hidden` property — on SVG elements
    // setting .hidden=false does not remove the attribute in Chrome, which
    // left the arrow display:none forever.
    cheeseGuideSvg.classList.add('cheese-guide-hidden');
    cheeseGuidePath.setAttribute('d', '');
    cheeseGuidePathUnder.setAttribute('d', '');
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
    let d;
    if ((absDr === 2 && absDc === 1) || (absDr === 1 && absDc === 2)) {
      // Knight-shaped move: curve the arrow like a hop.
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const vx = x2 - x1, vy = y2 - y1;
      const len = Math.hypot(vx, vy) || 1;
      const cx = mx - (vy / len) * 55, cy = my + (vx / len) * 55;
      d = 'M ' + x1 + ' ' + y1 + ' Q ' + cx.toFixed(0) + ' ' + cy.toFixed(0) + ' ' + x2 + ' ' + y2;
    } else {
      d = 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2;
    }
    cheeseGuidePath.setAttribute('d', d);
    cheeseGuidePathUnder.setAttribute('d', d);
    cheeseGuideFromCircle.setAttribute('cx', x1);
    cheeseGuideFromCircle.setAttribute('cy', y1);
    cheeseGuideSvg.classList.remove('cheese-guide-hidden');
  }

  const cheeseGuideCache = new Map(); // FEN -> cloud eval result (avoid re-asking Stockfish)

  async function fetchCloudEval(fen, turn) {
    if (cheeseGuideCache.has(fen)) return cheeseGuideCache.get(fen);
    const params = new URLSearchParams({ fen, multiPv: '1' });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const resp = await fetch('https://lichess.org/api/cloud-eval?' + params.toString(), {
        signal: ctrl.signal,
        headers: { Accept: 'application/json' }
      });
      if (!resp.ok) throw new Error('cloud eval HTTP ' + resp.status);
      const json = await resp.json();
      const pv = json.pvs && json.pvs[0];
      if (!pv || !pv.moves) throw new Error('cloud eval empty');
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
      const result = { uci: pv.moves.split(' ')[0], depth: json.depth, evalText };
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
    statusEl.textContent = '💡 Stockfish thinking…';
    setTimeout(async () => {
      if (token !== cheeseGuideToken || state !== stateRef || !cheeseGuideOn) return;
      let move = null;
      let label = 'Stockfish';
      let evalText = '';
      const fen = boardToFEN(state);
      if (fen) {
        try {
          const res = await fetchCloudEval(fen, state.turn);
          if (token !== cheeseGuideToken || state !== stateRef || !cheeseGuideOn) return;
          move = matchUciMove(res.uci);
          if (move) evalText = res.evalText + ', depth ' + res.depth;
        } catch (e) { /* uncached position / offline: local engine below */ }
      }
      if (token !== cheeseGuideToken || state !== stateRef || !cheeseGuideOn) return;
      if (!move) {
        label = 'Cheese Guide (offline engine)';
        const plan = cheeseGuidePlan(state);
        move = plan.timeLimitMs ? findBestMoveIterative(state, plan) : findBestMove(state, 3);
        if (!move || token !== cheeseGuideToken || state !== stateRef) return;
      }
      const after = cloneState(state);
      const applied = cloneMove(move);
      applyMove(after, applied);
      const san = toSAN(state, applied, after);
      if (label !== 'Stockfish') {
        const score = evaluate(after); // White-perspective centipawns
        const sideScore = state.turn === 'w' ? score : -score;
        if (gameStatus(after).winner === state.turn) evalText = '# mate';
        else if (Math.abs(score) >= 99000) evalText = sideScore > 0 ? '# mate' : 'equal';
        else {
          const pawns = sideScore / 100;
          evalText = Math.abs(pawns) < 0.05 ? 'equal' : (pawns > 0 ? '+' : '') + pawns.toFixed(1);
        }
      }
      drawCheeseGuideArrow(move);
      statusEl.textContent = '💡 ' + label + ': ' + san + ' (' + evalText + ')' +
        (isInCheck(state, state.turn) ? ' — your king is in check!' : '');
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
    statusEl.classList.remove('check', 'over', 'checkmate');
    resultEl.classList.remove('checkmate-result');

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
        playSound('end');
      } else {
        text = 'Draw — ' + status.reason;
        result = '🤝 Draw by ' + status.reason + '.';
        checkmateOverlay.hidden = true;
        mateAnimPlayed = false;
        playSound('end');
      }
      statusEl.textContent = text;
      statusEl.classList.add('over');
      resultEl.textContent = result;
      resultEl.hidden = false;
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
      knightShaped, // knights — and jesters tracing a knight step — hop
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
        const ghostFrames = exploded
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

  /* ---------- Online multiplayer (WebSocket rooms via server.js) ---------- */

  function setOnlineStatus(msg, isError) {
    onlineStatusEl.textContent = msg;
    onlineStatusEl.classList.toggle('error', !!isError);
  }

  function updateOnlineButtons() {
    const inRoom = !!onlineRoom;
    onlineCreateBtn.disabled = inRoom;
    onlineJoinBtn.disabled = inRoom;
    onlineCodeEl.disabled = inRoom;
    onlineLeaveBtn.hidden = !inRoom;
    onlineRoomLineEl.hidden = !inRoom;
    if (onlineRoom) onlineRoomEl.textContent = onlineRoom;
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
    onlineRoom = null;
    onlineConnected = false;
    receivingRemote = false;
    pendingOnlineAction = null;
    if (sock) { try { sock.close(); } catch (e) { /* ignore */ } }
    updateOnlineButtons();
  }

  function sendOnlineAction(action) {
    if (onlineSock && onlineSock.readyState === 1) {
      onlineSock.send(JSON.stringify(action));
      return;
    }
    pendingOnlineAction = action;
    if (onlineSock && onlineSock.readyState === 0) return; // already connecting
    try {
      onlineSock = new WebSocket(onlineWsUrl());
    } catch (e) {
      setOnlineStatus('Could not create a connection. Run "node server.js" and open the address it prints.', true);
      return;
    }
    onlineSock.onopen = () => {
      setOnlineStatus('Connected to the multiplayer server.');
      if (pendingOnlineAction) {
        onlineSock.send(JSON.stringify(pendingOnlineAction));
        pendingOnlineAction = null;
      }
    };
    onlineSock.onmessage = handleOnlineMessage;
    onlineSock.onerror = () => {
      setOnlineStatus('Could not connect. Make sure "node server.js" is running, then open the address it prints (http://localhost:8080).', true);
    };
    onlineSock.onclose = () => {
      onlineConnected = false;
      if (modeEl.value === 'online' && onlineRoom) {
        setOnlineStatus('Connection lost. Use Leave Room, then try again.', true);
        statusEl.textContent = 'Connection lost';
      }
    };
  }

  function handleOnlineMessage(e) {
    let msg;
    try { msg = JSON.parse(e.data); } catch (err) { return; }

    if (msg.type === 'created') {
      onlineRoom = msg.code;
      onlineColor = 'w';
      updateOnlineButtons();
      setOnlineStatus('Room ' + msg.code + ' created (you are White). Waiting for your opponent to join with this code…');
      statusEl.textContent = 'Waiting for opponent to join room ' + msg.code + '…';
    } else if (msg.type === 'start') {
      onlineRoom = msg.code;
      onlineColor = msg.color;
      onlineConnected = true;
      updateOnlineButtons();
      setOnlineStatus('Opponent connected — you play ' + (msg.color === 'w' ? 'White' : 'Black') + '. Good luck!');
      newGame(); // resets the board with our assigned color/orientation
    } else if (msg.type === 'move') {
      if (!onlineConnected || !msg.move) return;
      const want = msg.move;
      const match = generateLegalMoves(state, state.turn).find(m =>
        m.from.r === want.from.r && m.from.c === want.from.c &&
        m.to.r === want.to.r && m.to.c === want.to.c &&
        (m.promotion || null) === (want.promotion || null));
      if (!match) {
        setOnlineStatus('Move sync error: received move does not match this position. Both players should restart the room.', true);
        return;
      }
      receivingRemote = true;
      try { executeMove(match); } finally { receivingRemote = false; }
    } else if (msg.type === 'error') {
      setOnlineStatus(msg.message || 'Server error.', true);
    } else if (msg.type === 'peer-left') {
      onlineConnected = false;
      setOnlineStatus('Opponent left the room. Press Leave Room to play another mode.', true);
      statusEl.textContent = 'Opponent disconnected';
    }
  }

  function leaveOnline() {
    teardownOnlineSocket();
    modeEl.value = 'ai';
    setOnlineStatus('Not connected.');
    newGame();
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

  function onSquareClick(r, c) {
    if (modMode) { applyModTool(r, c); return; }
    if (r < 0 || c < 0 || r >= state.board.length || c >= state.board[0].length) return;
    if (modeEl.value === 'online' && (!onlineConnected || !onlineColor || state.turn !== onlineColor)) return;
    if (gameOver || pendingPromo || moveAnimating) return;
    if (isBotVsBot()) return; // spectator mode: the bots play themselves
    if (isAiMode() && state.turn !== humanColor()) return;

    // Clicking a highlighted destination executes the move
    if (selected) {
      const candidates = selectedMoves.filter(m => m.to.r === r && m.to.c === c);
      if (candidates.length > 0) {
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
    const canSelect = piece && piece.color === state.turn &&
      (!isAiMode() || piece.color === humanColor());

    if (selected && selected.r === r && selected.c === c) {
      selected = null;
      selectedMoves = [];
    } else if (canSelect) {
      selected = { r, c };
      selectedMoves = generateLegalMoves(state, state.turn)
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
    modPaletteEl.innerHTML = '';
    for (const color of ['w', 'b']) {
      for (const type of ['k', 'j', 'c', 'm', 't', 's', 'q', 'r', 'b', 'n', 'p']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mod-tool ' + color;
        btn.innerHTML = pieceIconHTML(type, color);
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
    if (modMode) continueFromMod();
    else enterModMode();
  }

  function newGame() {
    aiToken++;
    if (modeEl.value !== 'online' && onlineSock) teardownOnlineSocket();
    cancelMoveAnimation();
    stopCheckmateAnimation();
    modSnapshot = null;
    exitModMode();
    state = createInitialState();
    history = [];
    capturedBy = { w: [], b: [] };
    selected = null;
    selectedMoves = [];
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

  document.getElementById('new-game').addEventListener('click', newGame);
  modToggleEl.addEventListener('click', toggleModMode);
  cheeseGuideBtn.addEventListener('click', () => {
    cheeseGuideOn = !cheeseGuideOn;
    try { localStorage.setItem('cheesy-cheese-guide', cheeseGuideOn ? '1' : '0'); } catch (e) { /* ignore */ }
    updateCheeseGuideButton();
    if (cheeseGuideOn) refreshCheeseGuide();
    else { cheeseGuideToken++; clearCheeseGuideArrow(); restoreStatusText(); }
  });
  boardThemeBtn.addEventListener('click', () => {
    boardThemeIdx = (boardThemeIdx + 1) % BOARD_THEMES.length;
    applyBoardTheme();
  });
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
    render();
    updateModMsg();
  });
  document.getElementById('checkmate-new-game').addEventListener('click', () => {
    if (modeEl.value === 'online') return; // resetting here would desync the room
    newGame();
  });
  onlineCreateBtn.addEventListener('click', () => {
    setOnlineStatus('Connecting…');
    sendOnlineAction({ type: 'create' });
  });
  onlineJoinBtn.addEventListener('click', () => {
    const code = onlineCodeEl.value.toUpperCase().trim();
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      setOnlineStatus('Enter the 4-character room code first.', true);
      return;
    }
    setOnlineStatus('Connecting…');
    sendOnlineAction({ type: 'join', code });
  });
  onlineLeaveBtn.addEventListener('click', leaveOnline);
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
    gameStatus, toSAN, findBestMove, findBestMoveIterative, isEndgamePosition,
    cheeseGuidePlan, evaluate, perft, squareName, boardToFEN
  };
}
