/** DSH-Go waiting-policy Settings page dictionaries. */

export const NS = 'go-wait-policy'

/** Simplified Chinese copy for the waiting-policy page. */
export const zh = {
  'nav': '等待纪律',
  'title': '等待与进度检查',
  'description': '限制单次等待的时长，并要求长任务在等待期间检查进度。改动立即生效，写入当前配置档案。',
  'limit.title': '单次最长等待',
  'limit.hint': '任何单次等待、超时、阻塞调用都不得超过这个时长（秒）。',
  'progress.title': '允许定时检查',
  'progress.hint': '要求长任务在等待期间至少每 30 秒检查一次进度；关闭后只保留 180 秒上限。',
  'interval.title': '检查间隔',
  'interval.hint': '两次进度检查之间允许的最长间隔（秒）。',
  'enforce.title': '拦截超长等待',
  'enforce.hint': '拒绝工具调用请求的、超过上限的等待时长，并给出合规的替代做法。',
  'seconds': '{value} 秒',
  'invalid': '请输入 1 到 86400 之间的整数秒数。',
  'writeFailed': '保存失败，请重试。',
} satisfies Record<string, string>

/** Translation keys owned by the go-wait-policy namespace. */
export type GoWaitPolicyKey = keyof typeof zh

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** DSH-Go waiting-policy copy. */
    'go-wait-policy': GoWaitPolicyKey
  }
}

/** English copy for the same keys. */
export const en = {
  'nav': 'Waiting discipline',
  'title': 'Waits and progress checks',
  'description': 'Caps any single wait and requires long work to check progress while it waits. Changes apply immediately and are written to the current profile.',
  'limit.title': 'Longest single wait',
  'limit.hint': 'No single wait, timeout, or blocking call may exceed this many seconds.',
  'progress.title': 'Allow timed checks',
  'progress.hint': 'Require long work to check progress at least every 30 seconds while it waits; off keeps only the 180-second cap.',
  'interval.title': 'Check interval',
  'interval.hint': 'Longest gap, in seconds, allowed between two progress checks.',
  'enforce.title': 'Refuse over-long waits',
  'enforce.hint': 'Reject tool calls that request a longer wait than the cap and name a compliant alternative.',
  'seconds': '{value} s',
  'invalid': 'Enter a whole number of seconds between 1 and 86400.',
  'writeFailed': 'The Host did not save the change; try again.',
} satisfies Record<GoWaitPolicyKey, string>
