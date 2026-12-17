import { toast } from './toast.js';

/**
 * 复制文本到剪贴板,带失败反馈与降级:
 * 1. Clipboard API(仅安全上下文可用);
 * 2. 降级到隐藏 textarea + execCommand(http 局域网 IP 等场景),try/finally 保证移除。
 * silentOk=true 时成功不弹 Toast(供语录卡按钮只做按钮内反馈);失败一律弹错误 Toast。
 */
export async function copyText(text, { okMsg = '已复制到剪贴板', silentOk = false } = {}) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      if (!silentOk) toast(okMsg);
      return true;
    }
  } catch { /* 落到降级路径 */ }
  let ta = null;
  try {
    ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    if (ok) {
      if (!silentOk) toast(okMsg);
      return true;
    }
    throw new Error('execCommand 失败');
  } catch {
    toast('复制失败:浏览器拒绝了剪贴板访问', { tone: 'err' });
    return false;
  } finally {
    if (ta && ta.parentNode) ta.remove();
  }
}
