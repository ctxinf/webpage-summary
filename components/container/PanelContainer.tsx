import React, { useRef, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { PanelProvider, usePanel, PanelMode } from './PanelContext';
import { useResizable, useDraggable } from './internal/interactions';
import useWxtStorage from '@/hooks/useWxtStorage';
import { type StorageItemKey } from '#imports';

interface PanelContainerProps {
  children: React.ReactNode;
  defaultMode?: PanelMode;
  storageKey?: string | null;
  initialOffset?: { x: number; y: number };
}

type FloatingState = { width: number; height: number; left: string; top: string; right: string; bottom: string };

function UnifiedPanelRenderer({ children, storageKey, initialOffset }: { children: React.ReactNode, storageKey?: string | null, initialOffset?: { x: number; y: number } }) {
  const { mode } = usePanel();
  const containerRef = useRef<HTMLDivElement>(null);
  const isResizingRef = useRef(false);

  const floatingStateKey = storageKey ? (`local:${storageKey}-floating-state` as StorageItemKey) : null;
  const sidebarStateKey = storageKey ? (`local:${storageKey}-sidebar-width` as StorageItemKey) : null;
  
  const [floatingState, setFloatingState, isFloatingLoaded] = useWxtStorage<FloatingState | null>(floatingStateKey, null);
  const [sidebarWidth, setSidebarWidth, isSidebarLoaded] = useWxtStorage<number | null>(sidebarStateKey, null);

  const saveFloatingState = () => {
    if (mode === 'floating' && containerRef.current) {
      const el = containerRef.current;
      setFloatingState({
        width: el.offsetWidth,
        height: el.offsetHeight,
        left: el.style.left,
        top: el.style.top,
        right: el.style.right,
        bottom: el.style.bottom,
      });
    }
  };

  const { startDrag } = useDraggable({ 
    targetRef: containerRef, 
    enabled: mode === 'floating',
    onDragEnd: saveFloatingState 
  });

  const { startResize: startFloatingResize } = useResizable({ 
    targetRef: containerRef, 
    enabled: mode === 'floating',
    onResizeEnd: saveFloatingState 
  });

  const { startResize: startSidebarResize } = useResizable({ 
    targetRef: containerRef,
    enabled: mode === 'sidebar',
    // @ts-ignore
    modifyLeftOnResize: false,
    onResizeStart: () => {
      isResizingRef.current = true;
      if (containerRef.current) containerRef.current.style.transition = 'none';
    },
    onResizeEnd: () => {
      isResizingRef.current = false;
      if (containerRef.current) {
        containerRef.current.style.transition = '';
        const finalWidth = containerRef.current.offsetWidth;
        updateHostSqueeze(finalWidth, false);
        setSidebarWidth(finalWidth);
      }
    }
  });

  const speed = 0.3;
  
  const updateHostSqueeze = (width: number, disableTransition: boolean = false) => {
    let styleEl = document.getElementById('wps-sidebar-squeeze-style') as HTMLStyleElement;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'wps-sidebar-squeeze-style';
      document.head.appendChild(styleEl);
    }
    
    if (mode !== 'sidebar') {
      styleEl.textContent = '';
      return;
    }

    // On narrow viewports squeezing the host page would crush it to a
    // sliver (or negative width); overlay the panel instead.
    if (document.documentElement.clientWidth - width < 320) {
      styleEl.textContent = '';
      return;
    }

    const transitionRule = disableTransition 
      ? 'transition: none !important;' 
      : `transition: width ${speed}s cubic-bezier(0.16, 1, 0.3, 1), margin-right ${speed}s cubic-bezier(0.16, 1, 0.3, 1) !important;`;

    styleEl.textContent = `
      html { 
        width: calc(100% - ${width}px) !important; 
        margin-right: ${width}px !important; 
        ${transitionRule}
      }
    `;
  };

  useEffect(() => {
    const targetWidth = sidebarWidth || containerRef.current?.offsetWidth || 0;
    updateHostSqueeze(targetWidth, false);
    
    return () => {
      const styleEl = document.getElementById('wps-sidebar-squeeze-style');
      if (styleEl) styleEl.textContent = '';
    };
  }, [mode, sidebarWidth]);

  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      if (mode !== 'sidebar' || isResizingRef.current) return;
      for (const entry of entries) {
        updateHostSqueeze(entry.contentRect.width, false);
      }
    });
    
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [mode]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (mode === 'floating' && isFloatingLoaded) {
      if (floatingState) {
        // A size/position saved on a large screen must not push the panel
        // off a smaller (e.g. mobile) viewport.
        const margin = 16;
        const width = Math.min(floatingState.width, document.documentElement.clientWidth - 2 * margin);
        const height = Math.min(floatingState.height, window.innerHeight - 2 * margin);
        const clampPos = (value: string, viewport: number, size: number) => {
          const parsed = parseFloat(value);
          if (!Number.isFinite(parsed)) return value || '';
          return `${Math.min(Math.max(parsed, margin), Math.max(margin, viewport - size - margin))}px`;
        };
        el.style.width = `${width}px`;
        el.style.height = `${height}px`;
        el.style.left = floatingState.left ? clampPos(floatingState.left, document.documentElement.clientWidth, width) : '';
        el.style.top = floatingState.top ? clampPos(floatingState.top, window.innerHeight, height) : '';
        el.style.right = floatingState.right ? clampPos(floatingState.right, document.documentElement.clientWidth, width) : '';
        el.style.bottom = floatingState.bottom ? clampPos(floatingState.bottom, window.innerHeight, height) : '';
      } else {
        el.style.width = 'var(--webpage-summary-panel-width)';
        el.style.height = 'var(--webpage-summary-panel-height)';
        el.style.left = '';
        // Keep the whole panel on-screen: the default 4srem offsets only
        // apply when the viewport can afford them.
        const offsetX = initialOffset?.x ?? 0;
        const offsetY = initialOffset?.y ?? 0;
        el.style.top = `clamp(16px, calc(var(--webpage-summary-panel-top) + ${offsetY}px), calc(100dvh - var(--webpage-summary-panel-height) - 16px))`;
        el.style.right = `clamp(16px, calc(var(--webpage-summary-panel-right) + ${offsetX}px), calc(100% - var(--webpage-summary-panel-width) - 16px))`;
        el.style.bottom = '';
      }
      el.style.transform = 'none';
    } else if (mode === 'sidebar' && isSidebarLoaded) {
      if (sidebarWidth) {
        el.style.width = `${Math.min(sidebarWidth, document.documentElement.clientWidth)}px`;
      } else {
        el.style.width = 'var(--webpage-summary-panel-sidebar-width)';
      }
      el.style.height = '';
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
      el.style.transform = '';
    }
  }, [mode, isFloatingLoaded, floatingState, isSidebarLoaded, sidebarWidth]);

  // Rotation / window resize can strand the panel off-screen; pull it back in.
  useEffect(() => {
    const onResize = () => {
      const el = containerRef.current;
      if (!el) return;
      const margin = 16;
      if (mode === 'floating') {
        const width = Math.min(el.offsetWidth, document.documentElement.clientWidth - 2 * margin);
        const height = Math.min(el.offsetHeight, window.innerHeight - 2 * margin);
        el.style.width = `${width}px`;
        el.style.height = `${height}px`;
        const rect = el.getBoundingClientRect();
        if (el.style.left) {
          el.style.left = `${Math.min(Math.max(rect.left, margin), Math.max(margin, document.documentElement.clientWidth - width - margin))}px`;
        } else {
          el.style.right = `${Math.min(Math.max(document.documentElement.clientWidth - rect.right, margin), Math.max(margin, document.documentElement.clientWidth - width - margin))}px`;
        }
        if (el.style.bottom) {
          el.style.bottom = `${Math.min(Math.max(window.innerHeight - rect.bottom, margin), Math.max(margin, window.innerHeight - height - margin))}px`;
        } else {
          el.style.top = `${Math.min(Math.max(rect.top, margin), Math.max(margin, window.innerHeight - height - margin))}px`;
        }
      } else if (mode === 'sidebar') {
        el.style.width = `${Math.min(el.offsetWidth, document.documentElement.clientWidth)}px`;
        updateHostSqueeze(el.offsetWidth, true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mode]);

  if (!isFloatingLoaded || !isSidebarLoaded) return null;

  const isFloating = mode === 'floating';

  return (
    <div
      ref={containerRef}
      onPointerDown={isFloating ? startDrag : undefined}
      className={cn(
        "flex flex-col z-[2147483647]",
        isFloating
          ? "fixed bg-background rounded-xl shadow-[0_12px_48px_rgba(0,0,0,0.12)] border border-zinc-200/60 max-w-[calc(100%-2*var(--webpage-summary-panel-srem))] max-h-[calc(100dvh-2*var(--webpage-summary-panel-srem))] min-w-[min(calc(24*var(--webpage-summary-panel-srem)),calc(100%-2*var(--webpage-summary-panel-srem)))] min-h-[min(calc(14*var(--webpage-summary-panel-srem)),calc(100dvh-2*var(--webpage-summary-panel-srem)))]"
          : "fixed right-0 top-0 bottom-0 h-[100dvh] bg-background/95 backdrop-blur-xl border-l border-zinc-200 shadow-2xl text-zinc-950 max-w-full min-w-[min(calc(20*var(--webpage-summary-panel-srem)),100%)]"
      )}
    >
      {isFloating ? (
        <>
          <div className="absolute bottom-0 left-0 w-full h-3 cursor-ns-resize z-50 touch-none" onPointerDown={(e) => startFloatingResize(e, 'bottom')} />
          <div className="absolute top-0 left-0 w-3 h-full cursor-ew-resize z-50 touch-none" onPointerDown={(e) => startFloatingResize(e, 'left')} />
          <div className="absolute bottom-0 left-0 w-5 h-5 cursor-sw-resize z-50 touch-none" onPointerDown={(e) => startFloatingResize(e, 'bottomLeft')} />
        </>
      ) : (
        <div
          className="absolute top-0 left-0 w-3 h-full cursor-ew-resize z-50 hover:bg-zinc-900/10 transition-colors touch-none"
          onPointerDown={(e) => startSidebarResize(e, 'left')}
        />
      )}
      
      {children}
    </div>
  );
}

export function PanelContainer({ children, defaultMode = 'floating', storageKey, initialOffset }: PanelContainerProps) {
  return (
    <PanelProvider defaultMode={defaultMode}>
      <UnifiedPanelRenderer storageKey={storageKey} initialOffset={initialOffset}>
        {children}
      </UnifiedPanelRenderer>
    </PanelProvider>
  );
}
