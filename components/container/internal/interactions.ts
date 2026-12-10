import React, { RefObject, useEffect, useRef } from 'react';

type ResizeDirection =
  | 'top'
  | 'right'
  | 'bottom'
  | 'left'
  | 'topRight'
  | 'bottomRight'
  | 'bottomLeft'
  | 'topLeft';

interface UseResizableProps<T extends HTMLElement> {
  targetRef: RefObject<T | null>;
  enabled?: boolean;
  onResizeStart?: () => void;
  onResizeEnd?: () => void;
}

export function useResizable<T extends HTMLElement>({ 
  targetRef, 
  enabled = true,
  onResizeStart,
  onResizeEnd
}: UseResizableProps<T>) {
  const isResizingRef = useRef(false);
  const startMouse = useRef({ x: 0, y: 0 });
  const startDim = useRef({ width: 0, height: 0, left: 0, top: 0 });
  const resizeDir = useRef<ResizeDirection>('bottomRight');
  const limits = useRef({ minW: 0, maxW: Infinity, minH: 0, maxH: Infinity });

  const activePointerId = useRef<number | null>(null);

  const startResize = (event: React.PointerEvent, direction: ResizeDirection) => {
    if (!enabled || !targetRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();

    activePointerId.current = event.pointerId;
    isResizingRef.current = true;
    startMouse.current = { x: event.clientX, y: event.clientY };
    
    const el = targetRef.current;

    startDim.current = {
      width: el.offsetWidth,
      height: el.offsetHeight,
      left: el.offsetLeft,
      top: el.offsetTop,
    };
    resizeDir.current = direction;

    const computed = window.getComputedStyle(el);
    // Only plain px values are usable limits. Percentages and math functions
    // (e.g. max-width: 100%, min-width: min(384px, 100% - 32px)) would
    // parseFloat into bogus numbers (100% -> 100) and clamp resizing shut;
    // for those, fall back to no JS limit and let CSS min/max-width clamp.
    const pxLimit = (value: string, fallback: number) =>
      /^-?\d+(\.\d+)?px$/.test(value.trim()) ? parseFloat(value) : fallback;
    limits.current = {
      minW: pxLimit(computed.minWidth, 0),
      maxW: pxLimit(computed.maxWidth, Infinity),
      minH: pxLimit(computed.minHeight, 0),
      maxH: pxLimit(computed.maxHeight, Infinity),
    };

    if (onResizeStart) onResizeStart();

    document.addEventListener('pointermove', resize);
    document.addEventListener('pointerup', stopResize);
    document.addEventListener('pointercancel', stopResize);
  };

  const rafRef = useRef<number | null>(null);

  const resize = (event: PointerEvent) => {
    if (!isResizingRef.current || !targetRef.current) return;
    if (activePointerId.current !== null && event.pointerId !== activePointerId.current) return;
    
    // Calculate new dimensions immediately to avoid stale event data
    const diffX = event.clientX - startMouse.current.x;
    const diffY = event.clientY - startMouse.current.y;
    const dir = resizeDir.current;
    
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = requestAnimationFrame(() => {
      const el = targetRef.current;
      if (!el) return;

      const { minW, maxW, minH, maxH } = limits.current;

      let newW = startDim.current.width;
      let newH = startDim.current.height;
      let widthChanged = false;
      let heightChanged = false;

      if (dir === 'right' || dir === 'bottomRight' || dir === 'topRight') {
        newW = startDim.current.width + diffX;
        newW = Math.max(minW, Math.min(newW, maxW));
        el.style.width = `${newW}px`;
        widthChanged = true;
      }
      if (dir === 'left' || dir === 'bottomLeft' || dir === 'topLeft') {
        newW = startDim.current.width - diffX;
        newW = Math.max(minW, Math.min(newW, maxW));
        el.style.width = `${newW}px`;
        widthChanged = true;
      }
      if (dir === 'bottom' || dir === 'bottomRight' || dir === 'bottomLeft') {
        newH = startDim.current.height + diffY;
        newH = Math.max(minH, Math.min(newH, maxH));
        el.style.height = `${newH}px`;
        heightChanged = false; // We don't apply dynamic constraint to height
      }
      if (dir === 'top' || dir === 'topRight' || dir === 'topLeft') {
        newH = startDim.current.height - diffY;
        newH = Math.max(minH, Math.min(newH, maxH));
        el.style.height = `${newH}px`;
        heightChanged = false;
      }

      // Dynamic Content Constraint: physically stop shrinking if children are overflowing
      if (widthChanged) {
        const content = el.lastElementChild as HTMLElement;
        if (content && content.scrollWidth > Math.ceil(content.clientWidth)) {
          el.style.width = `${content.scrollWidth + (el.offsetWidth - el.clientWidth)}px`;
        }
      }
    });
  };

  const stopResize = () => {
    isResizingRef.current = false;
    activePointerId.current = null;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (onResizeEnd) onResizeEnd();
    document.removeEventListener('pointermove', resize);
    document.removeEventListener('pointerup', stopResize);
    document.removeEventListener('pointercancel', stopResize);
  };

  useEffect(() => {
    return () => {
      document.removeEventListener('pointermove', resize);
      document.removeEventListener('pointerup', stopResize);
      document.removeEventListener('pointercancel', stopResize);
    };
  }, []);

  return { startResize };
}

interface UseDraggableProps<T extends HTMLElement> {
  targetRef: RefObject<T | null>;
  enabled?: boolean;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

export function useDraggable<T extends HTMLElement>({ 
  targetRef, 
  enabled = true,
  onDragStart,
  onDragEnd
}: UseDraggableProps<T>) {
  const isDraggingRef = useRef(false);
  const startMouse = useRef({ x: 0, y: 0 });
  const startPos = useRef({ left: 0, top: 0 });

  const activePointerId = useRef<number | null>(null);

  const startDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!enabled || !targetRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const target = event.target as HTMLElement;
    const dragHandle = target.closest('[data-drag-handle]');
    if (!dragHandle) return;

    const controlEl = target.closest('button, select, input, textarea, a');
    if (controlEl) return;

    activePointerId.current = event.pointerId;
    startMouse.current = { x: event.clientX, y: event.clientY };
    const rect = targetRef.current.getBoundingClientRect();
    startPos.current = { left: rect.left, top: rect.top };
    isDraggingRef.current = true;

    if (onDragStart) onDragStart();

    document.addEventListener('pointermove', drag);
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);
  };

  const drag = (event: PointerEvent) => {
    if (!isDraggingRef.current || !targetRef.current) return;
    if (activePointerId.current !== null && event.pointerId !== activePointerId.current) return;
    const el = targetRef.current;
    
    const clientWidth = document.documentElement.clientWidth;
    const clientHeight = document.documentElement.clientHeight;
    const elementWidth = el.clientWidth;
    
    let newX = startPos.current.left + (event.clientX - startMouse.current.x);
    let newY = startPos.current.top + (event.clientY - startMouse.current.y);

    // Keep the whole panel inside the viewport with the same 16px margin
    // the saved-state clamp applies on drag end, so the panel stops at the
    // boundary instead of snapping back after release.
    const MARGIN = 16;
    const maxX = Math.max(MARGIN, clientWidth - elementWidth - MARGIN);
    newX = Math.min(Math.max(newX, MARGIN), maxX);

    const maxY = Math.max(MARGIN, clientHeight - el.clientHeight - MARGIN);
    newY = Math.min(Math.max(newY, MARGIN), maxY);

    const newRight = clientWidth - (newX + elementWidth);

    el.style.right = `${newRight}px`;
    el.style.top = `${newY}px`;
    el.style.left = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = 'none';
  };

  const endDrag = () => {
    isDraggingRef.current = false;
    activePointerId.current = null;
    if (onDragEnd) onDragEnd();
    document.removeEventListener('pointermove', drag);
    document.removeEventListener('pointerup', endDrag);
    document.removeEventListener('pointercancel', endDrag);
  };

  useEffect(() => {
    return () => {
      document.removeEventListener('pointermove', drag);
      document.removeEventListener('pointerup', endDrag);
      document.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  return { startDrag };
}
