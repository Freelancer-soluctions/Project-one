import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  extractMentionIds,
  parseMentions,
} from '../../../src/modules/notes/utils/mentionParser.js';
import { sanitizePrismaMessage } from '../../../src/utils/prisma/sanitizePrismaMessage.js';

const binaryStringArb = fc.string({ unit: 'binary', maxLength: 200 });

const mentionHtmlArb = fc
  .array(fc.integer({ min: 1, max: 100000 }), { maxLength: 8 })
  .map((ids) => ({
    html: ids
      .map(
        (id) =>
          `<p><span data-type="mention" data-id="${id}">@User${id}</span></p>`
      )
      .join(''),
    expectedIds: [...new Set(ids)].sort((a, b) => a - b),
  }));

type HtmlNode = {
  tag: 'div' | 'span' | 'p' | 'section';
  mentionId: number | null;
  children: HtmlNode[];
};

const { tree: nestedHtmlArb } = fc.letrec<{
  tree: HtmlNode;
  node: HtmlNode;
  leaf: HtmlNode;
}>((tie) => ({
  tree: fc.oneof({ depthSize: 'small' }, tie('leaf'), tie('node')),
  leaf: fc.record({
    tag: fc.constantFrom('div', 'span', 'p', 'section'),
    mentionId: fc.option(fc.integer({ min: 1, max: 100000 }), {
      nil: null,
    }),
    children: fc.constant([] as HtmlNode[]),
  }),
  node: fc.record({
    tag: fc.constantFrom('div', 'span', 'p', 'section'),
    mentionId: fc.option(fc.integer({ min: 1, max: 100000 }), {
      nil: null,
    }),
    children: fc.array(tie('tree'), { maxLength: 2, depthSize: 'small' }),
  }),
}));

function renderHtmlNode(node: HtmlNode): { html: string; ids: number[] } {
  const children = node.children.map(renderHtmlNode);
  const mention =
    node.mentionId === null
      ? ''
      : `<span data-type="mention" data-id="${node.mentionId}">@U</span>`;
  return {
    html: `<${node.tag}>${mention}${children.map((c) => c.html).join('')}</${node.tag}>`,
    ids: [
      ...(node.mentionId === null ? [] : [node.mentionId]),
      ...children.flatMap((c) => c.ids),
    ],
  };
}

const injectionPattern =
  /<\s*script|onerror\s*=|onload\s*=|union\s+select|drop\s+table|insert\s+into|delete\s+from|--\s|\/\*|\*\//i;

describe('mention parser properties', () => {
  it('parseMentions never throws for arbitrary binary strings', async () => {
    await fc.assert(
      fc.asyncProperty(binaryStringArb, (input) => {
        const result = parseMentions(input);
        expect(Array.isArray(result)).toBe(true);
      })
    );
  });

  it('extractMentionIds returns unique IDs that are present in the input', async () => {
    await fc.assert(
      fc.asyncProperty(mentionHtmlArb, async ({ html, expectedIds }) => {
        const result = await extractMentionIds(html);
        const ids = result.map((item) => item.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect([...ids].sort((a, b) => a - b)).toEqual(expectedIds);
        for (const id of ids) {
          expect(html).toContain(`data-id="${id}"`);
        }
      })
    );
  });

  it('extractMentionIds never throws and returns unique IDs for arbitrary binary strings', async () => {
    await fc.assert(
      fc.asyncProperty(binaryStringArb, async (input) => {
        const result = await extractMentionIds(input);
        const ids = result.map((item) => item.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
          expect(input).toContain(`data-id="${id}"`);
        }
      })
    );
  });

  it('handles deeply nested HTML with mentions and finds every ID', async () => {
    await fc.assert(
      fc.asyncProperty(nestedHtmlArb, async (root) => {
        const { html, ids } = renderHtmlNode(root);
        const parsed = parseMentions(html);
        expect(Array.isArray(parsed)).toBe(true);

        const result = await extractMentionIds(html);
        const returned = result.map((item) => item.id).sort((a, b) => a - b);
        const expected = [...new Set(ids)].sort((a, b) => a - b);
        expect(returned).toEqual(expected);
      }),
      { numRuns: 100 }
    );
  });
});

describe('sanitizePrismaMessage properties', () => {
  const prismaErrorArb = fc.record({
    code: fc.option(fc.string({ unit: 'binary', maxLength: 50 }), {
      nil: undefined,
    }),
    message: fc.string({ unit: 'binary', maxLength: 200 }),
  });

  it('never throws and default output contains no injection patterns', async () => {
    await fc.assert(
      fc.asyncProperty(prismaErrorArb, (err) => {
        let output = '';
        expect(() => {
          output = sanitizePrismaMessage(err);
        }).not.toThrow();
        // `includeOriginal` (dev-only) appends the raw message by design; the
        // production path tested here must never echo injection payloads.
        expect(output).not.toMatch(injectionPattern);
      })
    );
  });
});
