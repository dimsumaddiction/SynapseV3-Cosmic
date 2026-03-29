import './index.css'
import { useEffect, useState, useRef, useMemo } from 'react'
import './styles/hollywood-base.css'
import 'iconify-icon';
import { applyTheme } from "./themeloader.js";

function ConsoleWindow() {
  const [logs, setLogs] = useState([])
  const [search, setSearch] = useState('')
  const [autoscroll, setAutoscroll] = useState(true)
  const logsContainerRef = useRef(null)

  const applyConsoleTheme = async (themeName = null) => {
    if (!themeName) {
      try {
        const saved = JSON.parse(localStorage.getItem('synapse_settings') || '{}')
        themeName = saved.selectedTheme || localStorage.getItem('selectedTheme') || 'hollywood-classic'
      } catch {
        themeName = 'hollywood-classic'
      }
    }
    
    await applyTheme(themeName)
    document.body.setAttribute('data-theme', themeName)
    const appWrapper = document.getElementById('root')
    if (appWrapper) appWrapper.classList.add('synapse-theme')
    document.body.classList.add('synapse-theme')

    document.documentElement.style.height = '100%'
    document.body.style.height = '100%'
    document.body.style.margin = '0'
    if (appWrapper) {
      appWrapper.style.height = '100%'
      appWrapper.style.overflow = 'hidden' 
    }
  }

  useEffect(() => {
    applyConsoleTheme()

    const unsubscribe = window.electron?.onThemeChange?.((themeName) => {
      applyConsoleTheme(themeName)
    })

    // Pre-load preserved logs if enabled
    try {
      const savedSettings = JSON.parse(localStorage.getItem('synapse_settings') || '{}')
      if (savedSettings.preserveLogs) {
        const preserved = JSON.parse(localStorage.getItem('synapse_preserved_logs') || '[]')
        if (preserved.length > 0) setLogs(preserved)
      }
    } catch (e) {}

    const offOutput = window.electron?.onCosmicOutput?.((pid, status, message) => {
      setLogs(prev => {
        let maxLogs = 720;
        let pLogs = false;
        try {
          const saved = JSON.parse(localStorage.getItem('synapse_settings') || '{}')
          if (saved.maxLogCount !== undefined) maxLogs = saved.maxLogCount;
          if (saved.preserveLogs !== undefined) pLogs = saved.preserveLogs;
        } catch {}
        
        const newLogs = [...prev, { id: Date.now() + Math.random(), pid, status, message }];
        const limitedLogs = newLogs.length > maxLogs ? newLogs.slice(newLogs.length - maxLogs) : newLogs;
        
        if (pLogs) {
           localStorage.setItem('synapse_preserved_logs', JSON.stringify(limitedLogs))
        }
        
        return limitedLogs;
      });
    })

    return () => {
      if (unsubscribe) unsubscribe()
      if (offOutput) offOutput()
    }
  }, [])

  useEffect(() => {
    if (autoscroll && logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [logs, autoscroll])

  const copyLogs = () => {
    const text = logs.map(l => l.message).join('\n')
    navigator.clipboard.writeText(text)
  }

  const clearLogs = () => {
    setLogs([])
    localStorage.removeItem('synapse_preserved_logs')
  }

  const filteredLogs = useMemo(() => {
    if (!search.trim()) return logs;
    return logs.filter(l => l.message.toLowerCase().includes(search.toLowerCase()))
  }, [logs, search])

  const getLogStyle = (status) => {
    switch(status) {
      case 1: return { color: '#e5c07b' }
      case 2: return { color: '#e06c75' }
      case 3: return { color: '#61afef' }
        default: return { color: 'inherit' }
    }
  }

  return (
    <div id="application" className="flex flex-col max-w-full max-h-full w-full h-full select-none overflow-hidden text-inherit">
        <div className="hw-titlebar flex items-center w-full h-8 px-2" style={{ WebkitAppRegion: 'drag' }}>
            <div id="titlebar-middle-text" className="pl-2 font-semibold text-sm pt-0">Synapse Console</div>
            <div id="controls" className="flex ml-auto z-10 h-full drop-shadow-md" style={{ WebkitAppRegion: 'no-drag' }}>
                <div className="control p-2 flex items-center justify-center cursor-pointer" onClick={() => window.electron?.consoleMinimize?.()}>
                    <iconify-icon icon="fluent:subtract-16-regular"></iconify-icon>
                </div>
                <div className="control p-2 flex items-center justify-center cursor-pointer" onClick={() => window.electron?.consoleMaximize?.()}>
                    <iconify-icon icon="fluent:maximize-16-regular"></iconify-icon>
                </div>
                <div className="control p-2 flex items-center justify-center cursor-pointer hover:bg-red-500" onClick={() => window.electron?.consoleClose?.()}>
                    <iconify-icon icon="fluent:dismiss-16-regular"></iconify-icon>
                </div>
            </div>
        </div>

        <div className="flex flex-col w-full h-full overflow-hidden hw-pane">
          <div className="console-header flex w-full items-center gap-2 p-2 shrink-0 border-b border-black/20 bg-black/10">
            <button className="hw-button rounded-md px-3 py-1.5 text-sm flex items-center justify-center gap-1" onClick={copyLogs}>
              <iconify-icon icon="fluent:clipboard-20-filled"></iconify-icon>
              Copy
            </button>
            <button className="hw-button rounded-md px-3 py-1.5 text-sm flex items-center justify-center gap-1" onClick={clearLogs}>
              <iconify-icon icon="fluent:eraser-20-filled"></iconify-icon>
              Clear
            </button>
            <div className="hw-textbox rounded-md grow h-[30px] flex px-2 py-1 items-center gap-2 border border-black/20">
                <iconify-icon icon="fluent:search-20-filled" className="opacity-50"></iconify-icon>
                <input
                  className="w-full h-full bg-transparent outline-none text-sm placeholder-gray-400"
                  placeholder="Search console..."
                  value={search} onChange={e => setSearch(e.target.value)}
                />
            </div>
            
            <div className="flex items-center gap-2 px-2 cursor-pointer select-none" onClick={() => setAutoscroll(!autoscroll)}>
              <div className={`hw-checkbox relative inline-flex items-center h-6 w-11 flex-shrink-0 rounded-full cursor-pointer border transition-colors duration-200 ease-in-out ${autoscroll ? 'on' : ''}`}>
                <div className="pointer-events-none relative inline-block rounded-full h-4 w-4 transform bg-white shadow transition-all duration-200 ease-in-out" style={{ transform: autoscroll ? 'translateX(1.5rem)' : 'translateX(0.25rem)' }}></div>
              </div>
              <span className="text-sm opacity-80">Autoscroll</span>
            </div>
            
          </div>

          <div ref={logsContainerRef} className="console-contents flex flex-col w-full h-full p-3 overflow-auto font-mono text-sm leading-relaxed pb-8" style={{ flex: 1, userSelect: 'text' }}>
            {filteredLogs.map(log => (
               <div key={log.id} style={getLogStyle(log.status)} className="whitespace-pre-wrap break-all py-0.5">
                 {log.message}
               </div>
            ))}
            {filteredLogs.length === 0 && (
               <div className="italic opacity-50 flex items-center justify-center h-full w-full select-none">
                 No console output...
               </div>
            )}
          </div>
        </div>
    </div>
  )
}

export default ConsoleWindow
