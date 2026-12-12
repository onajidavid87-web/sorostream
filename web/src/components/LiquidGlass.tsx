import { useEffect, useRef } from "react";
import html2canvas from "html2canvas";
import { Container } from "../lib/liquid-glass/container.js";
import { Button } from "../lib/liquid-glass/button.js";
import "../lib/liquid-glass/glass.css";

declare global {
  interface Window {
    html2canvas?: typeof html2canvas;
    Button?: typeof Button;
  }
}

export interface LiquidDockItem {
  id: string;
  label: string;
  onClick: () => void;
}

interface LiquidGlassDockProps {
  items: LiquidDockItem[];
  activeId: string;
}

/**
 * Mounts a real WebGL Liquid Glass Container + nested Glass Buttons
 * from dashersw/liquid-glass-js.
 */
export function LiquidGlassDock({ items, activeId }: LiquidGlassDockProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    window.html2canvas = html2canvas;
    window.Button = Button;

    host.innerHTML = "";
    const container = new Container({
      borderRadius: 28,
      type: "pill",
      tintOpacity: 0.25,
    });

    const buttons = items.map((item) => {
      const btn = new Button({
        text: item.label,
        size: 15,
        type: "pill",
        tintOpacity: item.id === activeId ? 0.45 : 0.18,
        warp: item.id === activeId,
        onClick: () => item.onClick(),
      });
      container.addChild(btn);
      return btn;
    });

    if (container.element) {
      host.appendChild(container.element);
    }

    return () => {
      for (const b of buttons) {
        container.removeChild(b);
      }
      if (container.element && container.element.parentNode === host) {
        host.removeChild(container.element);
      }
    };
  }, [items, activeId]);

  return <div ref={hostRef} className="liquid-dock-host" />;
}
