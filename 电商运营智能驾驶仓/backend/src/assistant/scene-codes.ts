/** PRD / 详细设计场景编码（含自由提问） */
export const ASSISTANT_SCENE_CODES = [
  'analyze_sales',
  'analyze_product',
  'daily_report',
  'optimize_product',
  'analyze_competitor',
  'free_text',
] as const;

export type BuiltinAssistantSceneCode = (typeof ASSISTANT_SCENE_CODES)[number];

/** 外部专家直聊：scene_code = ext_<agentCode>（T4-01 波次 E） */
export const EXTERNAL_SCENE_PREFIX = 'ext_' as const;

/** 内置 + 外部直聊 scene */
export type AssistantSceneCode = BuiltinAssistantSceneCode | string;

/** 快捷入口五场景（不含 free_text） */
export const ASSISTANT_QUICK_SCENE_CODES = [
  'analyze_sales',
  'analyze_product',
  'daily_report',
  'optimize_product',
  'analyze_competitor',
] as const;

export const ASSISTANT_SCENE_LABELS: Record<BuiltinAssistantSceneCode, string> = {
  analyze_sales: '分析销售',
  analyze_product: '分析商品',
  daily_report: '生成日报',
  optimize_product: '优化商品',
  analyze_competitor: '分析竞品',
  free_text: '自由提问',
};

/** 场景默认首问（快捷入口） */
export const ASSISTANT_SCENE_DEFAULT_QUESTIONS: Record<
  (typeof ASSISTANT_QUICK_SCENE_CODES)[number],
  string
> = {
  analyze_sales: '请分析近期销售变化原因，并给出可执行建议。',
  analyze_product: '请分析当前重点商品表现与问题，并给出优化方向。',
  daily_report: '请生成今日经营日报，突出关键指标与异常。',
  optimize_product: '请给出商品优化建议，并拆成可执行步骤。',
  analyze_competitor: '请分析竞品动态与应对建议。',
};

const AGENT_CODE_PATTERN = /^[a-z][a-z0-9_]{1,62}$/;

export function isExternalSceneCode(value: string): boolean {
  if (!value.startsWith(EXTERNAL_SCENE_PREFIX)) return false;
  const agentCode = value.slice(EXTERNAL_SCENE_PREFIX.length);
  return AGENT_CODE_PATTERN.test(agentCode);
}

export function externalSceneCode(agentCode: string): string {
  return `${EXTERNAL_SCENE_PREFIX}${agentCode}`;
}

export function externalAgentCodeFromScene(sceneCode: string): string | null {
  if (!isExternalSceneCode(sceneCode)) return null;
  return sceneCode.slice(EXTERNAL_SCENE_PREFIX.length);
}

export function isAssistantSceneCode(value: string): value is AssistantSceneCode {
  return (
    (ASSISTANT_SCENE_CODES as readonly string[]).includes(value) ||
    isExternalSceneCode(value)
  );
}

export function sceneTitle(
  sceneCode: AssistantSceneCode,
  question?: string,
  externalLabel?: string,
): string {
  const fromQuestion = question?.trim();
  if (fromQuestion) {
    return fromQuestion.slice(0, 128);
  }
  if (isExternalSceneCode(sceneCode)) {
    return (externalLabel || externalAgentCodeFromScene(sceneCode) || sceneCode).slice(
      0,
      128,
    );
  }
  return ASSISTANT_SCENE_LABELS[sceneCode as BuiltinAssistantSceneCode] ?? sceneCode;
}
