declare module '*player-data/index.json' {
  const data: unknown;
  export default data;
}

declare module '*.bin' {
  const data: ArrayBuffer;
  export default data;
}
