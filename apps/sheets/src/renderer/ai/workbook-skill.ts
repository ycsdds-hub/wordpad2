import type { AgentSkill } from '@genoffice/agent-core'
import { MAC_SHORTCUT_PROMPT_NOTE } from '@genoffice/i18n'
import basePrompt from './prompts/base.md?raw'
import { verifySheetsResponse } from './response-verify'
import {
  WORKBOOK_TOOLS,
  buildWorkbookContext,
  executeWorkbookTool,
  type SheetsSkillDeps,
} from './tools'

/**
 * The workbook DSL as an AgentSkill: mirrors createDocsSkill's shape
 * (systemPrompt + tools + buildContext + executeTool) so it plugs into the
 * same packages/agent-core AgentLoop docx uses.
 *
 * Prompt layout: the always-loaded base prompt (prompts/base.md) stays small
 * — workflow, op catalog, cross-cutting discipline — while per-domain field
 * definitions and conventions live in prompts/guides/*.md, loaded on demand
 * via load_guide.
 */
export function createWorkbookSkill(deps: SheetsSkillDeps): AgentSkill {
  return {
    id: 'sheets',
    // wordpad2 fork: name this computer's shortcut keys
    systemPrompt: basePrompt + MAC_SHORTCUT_PROMPT_NOTE,
    tools: WORKBOOK_TOOLS,
    buildContext: () => buildWorkbookContext(deps),
    executeTool: (call, signal) => executeWorkbookTool(call, deps, signal),
    verifyResponse: verifySheetsResponse,
  }
}
