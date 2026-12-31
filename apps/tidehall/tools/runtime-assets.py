"""Patch only the asset source in a clean, pinned Manabrew checkout.
Tidehall sends the Forge files required for the current match to its worker.
Keep upstream's file reader and the engine's game behavior intact.
"""
from pathlib import Path
import sys

main = Path(sys.argv[1]) / 'forge-harness/native/wasm-src/forge/harness/wasm/WasmMain.java'
source = main.read_text()
start = source.index('    /**\n     * Assets embedded')
end = source.index('    @JS(args = {"fn"}', start)
if source.count('loadEmbeddedAssets(t0);') != 1:
    raise SystemExit('Review the updated Forge asset loader first')
main.write_text((source[:start] + '''    // Tidehall supplies a per-match file stream instead of embedding the entire card pool.
    @JS.Coerce
    @JS("return globalThis.__forgeAssets;")
    private static native String tidehallFiles();

    private static void loadMatchFiles() throws Exception {
        Path root = Path.of("/forge-gui");
        Files.createDirectories(root);
        byte[] data = tidehallFiles().getBytes(StandardCharsets.UTF_8);
        try (InputStream files = new java.io.ByteArrayInputStream(data)) {
            writeFramed(files, root);
        }
    }

''' + source[end:]).replace('loadEmbeddedAssets(t0);', 'loadMatchFiles();'))
