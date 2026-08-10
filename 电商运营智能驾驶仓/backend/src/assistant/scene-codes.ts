/** PRD / 详细设计场景编码（含自由提问） */
export const ASSISTANT_SCENE_CODES = [
  'analyze_sales',
  'analyze_product',
  'daily_report',
  'optimize_product',
  'analyze_competitor',
  'free_text',
] as const;

export type AssistantSceneCode = (typeof ASSISTANT_SCENE_CODES)[number];

/** 快捷入口五场景（不含 free_text） */
export const ASSISTANT_QUICK_SCENE_CODES = [
  'analyze_sales',
  'analyze_product',
  'daily_report',
  'optimize_product',
  'analyze_competitor',
] as const;

export const ASSISTANT_SCENE_LABELS: Record<AssistantSceneCode, string> = {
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

export function isAssistantSceneCode(value: string): value is AssistantSceneCode {
  return (ASSISTANT_SCENE_CODES as readonly string[]).includes(value);
}

export function sceneTitle(sceneCode: AssistantSceneCode, question?: string): string {
  const label = ASSISTANT_SCENE_LABELS[sceneCode];
  const fromQuestion = question?.trim();
  if (fromQuestion) {
    return fromQuestion.slice(0, 128);
  }
  return label;
}
