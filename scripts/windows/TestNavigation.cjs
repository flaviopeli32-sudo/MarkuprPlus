// Run only on an isolated Windows CI desktop. Exercise actual Windows hit testing
// using the app's overlay manager and a disposable Chromium test page.
const {app,screen,BrowserWindow} = require('electron');
const {promisify} = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const assert = require('node:assert/strict');
const {CaptureOverlayManager} = require('../../src/main/capture/CaptureOverlayManager.ts');
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
app.disableHardwareAcceleration();
const timeout = setTimeout(()=>app.exit(2),45000);
app.whenReady().then(async()=>{
  const {bounds,scaleFactor} = screen.getPrimaryDisplay();
  const page = new BrowserWindow({...bounds, frame:false, show:false});
  await page.loadURL('data:text/html,'+encodeURIComponent(`<body style="margin:0">
    <input style="width:100%;height:100vh"><script>
    window.counts=[0,0];addEventListener('click',()=>counts[0]++);
    addEventListener('wheel',()=>counts[1]++);</script>`));
  page.show();
  page.focus();
  let overlay,send;
  const manager = new CaptureOverlayManager();
  manager.configure({
    inputMonitor:{health:()=>({state:'running',platform:'win32',restartCount:0}),
      start:async cb=>{send=cb},stop:async()=>{}},
    loadRenderer:async win=>{overlay=win;await win.loadURL('data:text/html,<body>Draw</body>')}
  });
  await manager.beginAnnotation('test',{kind:'screen',sourceId:'screen:1:0',displayId:'1',
    displayBounds:bounds,sourceName:'Desktop',scaleFactor});
  let seq=0;
  const input=(modifierDown,zooming=false)=>send({sequence:++seq,modifierDown,zooming,
      primaryDown:false,cursor:{x:611,y:497},capturedAt:Date.now()});
  const hwnd=page.getNativeWindowHandle().readBigUInt64LE().toString();
  async function check(n) {
    await wait(180);
    assert.equal(overlay.isVisible(),false);
    assert.equal(overlay.isAlwaysOnTop(),false);
    const x=n===1 ? 611 : Math.floor(bounds.width/2);
    const y=n===1 ? 497 : Math.floor(bounds.height/2);
    const p=screen.dipToScreenPoint({x,y});
    await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',`
      $ErrorActionPreference='Stop'
      Add-Type -Namespace CI -Name Mouse -MemberDefinition '
      [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr WindowFromPoint(long p);
      [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr h,int flag);
      [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
      [System.Runtime.InteropServices.DllImport("user32.dll")] public static extern void mouse_event(int flags,int x,int y,int data,int extra);'
      $root=[CI.Mouse]::GetAncestor([CI.Mouse]::WindowFromPoint(([long]${p.y} -shl 32) + ${p.x}),2)
      if ($root.ToInt64() -ne ${hwnd}) {throw "Wrong click target $root"}
      [CI.Mouse]::SetCursorPos(${p.x},${p.y})
      Start-Sleep -Milliseconds 100
      [CI.Mouse]::mouse_event(2,0,0,0,0)
      [CI.Mouse]::mouse_event(4,0,0,0,0)
      [CI.Mouse]::mouse_event(2048,0,0,120,0)
    `],{windowsHide:true,timeout:8000});
    await wait(300);
    assert.deepEqual(await page.webContents.executeJavaScript('counts'),[n,n]);
    console.log('Windows click and wheel reached page',x,y);
  }
  await check(1);
  input(true);
  assert(overlay.isVisible());
  assert.equal(overlay.getBounds().width,bounds.width);
  input(false,true);
  await check(2);
  input(false);
  input(true);
  input(false);
  await check(3);
  manager.destroy();
  clearTimeout(timeout);
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
