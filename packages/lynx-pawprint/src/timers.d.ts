// Lynx provides these timers on both the main and background threads, and so does every
// browser; the DOM and Node type libraries are left out so nothing else from them leaks in.
declare function setTimeout(callback: () => void, ms: number): number;
declare function clearTimeout(id: number): void;
