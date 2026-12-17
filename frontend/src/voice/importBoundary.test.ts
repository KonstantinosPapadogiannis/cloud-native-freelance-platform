/**
 * The voice layer must never reach confirm: src/voice/** may not import the assistant API or hook
 * at runtime. Type-only imports stay allowed, because the read-only view is typed from UseAssistant.
 */
import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: path.resolve(import.meta.dirname, '../..') });
const RULE = '@typescript-eslint/no-restricted-imports';

async function restricted(code: string, filePath = 'src/voice/probe.ts') {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === RULE).length;
}

describe('voice import boundary (ESLint)', () => {
  it.each([
    "import { useAssistant } from '@/hooks/useAssistant';",
    "import { streamChat } from '@/api/assistant';",
    "import { confirmAction } from '../api/assistant';",
    "import * as hook from '../../hooks/useAssistant';",
    "export { confirmAction } from '@/api/assistant';",
  ])('rejects %s', async (code) => {
    expect(await restricted(code)).toBe(1);
  });

  it('allows a type-only import of the hook', async () => {
    expect(await restricted("import type { UseAssistant } from '@/hooks/useAssistant';")).toBe(0);
  });

  it('applies only inside src/voice', async () => {
    const code = "import { useAssistant } from '@/hooks/useAssistant';";
    expect(await restricted(code, 'src/components/assistant/probe.ts')).toBe(0);
  });
}, 30000);
