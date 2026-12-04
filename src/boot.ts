import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk';
import { restoreStorage } from './storage';
// Settings are restored from the Even app's storage before the app module reads them at load.
// Outside the Even app (a plain browser) there is no bridge, so the app starts right away.
if (typeof (window as unknown as { flutter_inappwebview?: { callHandler?: unknown } }).flutter_inappwebview?.callHandler === 'function') {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const bridge = await Promise.race([waitForEvenAppBridge(), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('timeout')), 3000); })]);
    await Promise.race([restoreStorage(bridge), new Promise(resolve => setTimeout(resolve, 3000))]);
  } catch { /* Start with what localStorage has. */ }
  finally { clearTimeout(timeout); }
}
await import('./main');
