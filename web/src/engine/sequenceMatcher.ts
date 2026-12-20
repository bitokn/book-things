/**
 * Faithful TypeScript port of Python's difflib.SequenceMatcher
 * with isjunk=None and autojunk=False, matching compare_extracted_texts.py.
 */

export interface Match {
  a: number;
  b: number;
  size: number;
}

export type OpcodeTag = 'equal' | 'replace' | 'delete' | 'insert';

export type Opcode = [OpcodeTag, number, number, number, number];

export class SequenceMatcher {
  private readonly a: readonly string[];
  private readonly b: readonly string[];
  private readonly b2j: Map<string, number[]>;
  private matchingBlocksCache: Match[] | null = null;
  private opcodesCache: Opcode[] | null = null;

  constructor(a: readonly string[], b: readonly string[]) {
    this.a = a;
    this.b = b;
    this.b2j = new Map<string, number[]>();

    for (let i = 0; i < b.length; i++) {
      const elt = b[i];
      const indices = this.b2j.get(elt);
      if (indices) {
        indices.push(i);
      } else {
        this.b2j.set(elt, [i]);
      }
    }
  }

  findLongestMatch(alo = 0, ahi = this.a.length, blo = 0, bhi = this.b.length): Match {
    let besti = alo;
    let bestj = blo;
    let bestsize = 0;

    let j2len = new Map<number, number>();

    for (let i = alo; i < ahi; i++) {
      const newj2len = new Map<number, number>();
      const indices = this.b2j.get(this.a[i]);
      if (indices) {
        for (let idx = 0; idx < indices.length; idx++) {
          const j = indices[idx];
          if (j < blo) continue;
          if (j >= bhi) break;
          const k = (j2len.get(j - 1) ?? 0) + 1;
          newj2len.set(j, k);
          if (k > bestsize) {
            besti = i - k + 1;
            bestj = j - k + 1;
            bestsize = k;
          }
        }
      }
      j2len = newj2len;
    }

    return { a: besti, b: bestj, size: bestsize };
  }

  getMatchingBlocks(): Match[] {
    if (this.matchingBlocksCache !== null) {
      return this.matchingBlocksCache;
    }

    const la = this.a.length;
    const lb = this.b.length;

    const queue: Array<[number, number, number, number]> = [[0, la, 0, lb]];
    const matchingBlocks: Match[] = [];

    while (queue.length > 0) {
      const [alo, ahi, blo, bhi] = queue.pop()!;
      const x = this.findLongestMatch(alo, ahi, blo, bhi);
      const { a: i, b: j, size: k } = x;
      if (k > 0) {
        matchingBlocks.push(x);
        if (alo < i && blo < j) {
          queue.push([alo, i, blo, j]);
        }
        if (i + k < ahi && j + k < bhi) {
          queue.push([i + k, ahi, j + k, bhi]);
        }
      }
    }

    matchingBlocks.sort((m1, m2) => m1.a - m2.a || m1.b - m2.b || m1.size - m2.size);

    let i1 = 0;
    let j1 = 0;
    let k1 = 0;
    const nonAdjacent: Match[] = [];

    for (const { a: i2, b: j2, size: k2 } of matchingBlocks) {
      if (i1 + k1 === i2 && j1 + k1 === j2) {
        k1 += k2;
      } else {
        if (k1 > 0) {
          nonAdjacent.push({ a: i1, b: j1, size: k1 });
        }
        i1 = i2;
        j1 = j2;
        k1 = k2;
      }
    }
    if (k1 > 0) {
      nonAdjacent.push({ a: i1, b: j1, size: k1 });
    }
    nonAdjacent.push({ a: la, b: lb, size: 0 });

    this.matchingBlocksCache = nonAdjacent;
    return nonAdjacent;
  }

  getOpcodes(): Opcode[] {
    if (this.opcodesCache !== null) {
      return this.opcodesCache;
    }

    let i = 0;
    let j = 0;
    const answer: Opcode[] = [];

    for (const { a: ai, b: bj, size } of this.getMatchingBlocks()) {
      let tag: OpcodeTag | '' = '';
      if (i < ai && j < bj) {
        tag = 'replace';
      } else if (i < ai) {
        tag = 'delete';
      } else if (j < bj) {
        tag = 'insert';
      }
      if (tag) {
        answer.push([tag, i, ai, j, bj]);
      }
      i = ai + size;
      j = bj + size;
      if (size > 0) {
        answer.push(['equal', ai, i, bj, j]);
      }
    }

    this.opcodesCache = answer;
    return answer;
  }

  ratio(): number {
    const total = this.a.length + this.b.length;
    if (total === 0) return 1.0;
    let matches = 0;
    for (const block of this.getMatchingBlocks()) {
      matches += block.size;
    }
    return (2.0 * matches) / total;
  }
}
