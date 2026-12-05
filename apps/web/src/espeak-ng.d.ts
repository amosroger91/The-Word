declare module 'espeak-ng' {
  interface ESpeakInstance { FS: { readFile(path: string, options: { encoding: 'utf8' }): string } }
  export default function ESpeakNG(options: {
    arguments: string[];
    instantiateWasm?: (imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) => object;
  }): Promise<ESpeakInstance>;
}
