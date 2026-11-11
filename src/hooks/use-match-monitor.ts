import { useEffect, useState } from "react";

/** Track connection and age without rendering browser-only state during SSR. */
export function useMatchMonitor() {
  const [now, setNow] = useState(0);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => { setNow(Date.now()); setOnline(navigator.onLine); };
    update();
    const timer = window.setInterval(update, 1000);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return { now, online };
}