# Formcast AI v3 for Windows

Use your own NVIDIA GPU for two separate jobs. Figure Studio makes reference images from text with SDXL. Formcast AI builds a 3D shape from one to four views with Hunyuan3D-2mv. You can skip SDXL if you already have photos or a saved project.

[Download the Windows companion](https://bftsystems.github.io/StudioShelf/downloads/) · [Open Studio Shelf](https://bftsystems.github.io/StudioShelf/) · [Read the Formcast guide](https://github.com/bftsystems/StudioShelf/blob/main/apps/formcast/README.md)

## Install once

Use a writable local folder on a Windows NVIDIA computer with current drivers. Allow about 12 GB for both model files combined, plus room for ComfyUI Portable, its archive, working files and projects. The companion includes Python source and launch scripts. ComfyUI and the two generative checkpoints are separate downloads. No API key or separate Python install is needed.

1. Get [ComfyUI Portable for NVIDIA](https://docs.comfy.org/installation/comfyui_portable_windows). Extract it with 7-Zip, for example to `C:\AI\ComfyUI_windows_portable`. Keep the supplied folder names.
2. Extract the Windows companion ZIP. Move the entire **Formcast-AI** folder inside **ComfyUI_windows_portable**, beside **run_nvidia_gpu.bat**, **python_embeded** and **ComfyUI**. Check the path below. If upgrading, save projects and keep your old installation separate. Copy verified model files into the new models folder.
3. For text-to-image, review the [SDXL license](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0). Double-click **Install-Figure-Model.cmd** in Formcast-AI and enter **Y** if you accept the terms. Wait for the 6.94 GB download and verification. Alternatively place a trusted, licensed SDXL illustration checkpoint in `Formcast-AI\models` as a .safetensors file. Restart after adding checkpoints.
4. Close other ComfyUI processes. Review [Tencent’s license](https://huggingface.co/tencent/Hunyuan3D-2mv/blob/main/LICENSE). Double-click **Start-Formcast.cmd** and enter **Y** if you accept the terms for the 4.93 GB Hunyuan3D-2mv model. This model is required for the companion to start. The launcher verifies both size and SHA-256 for its default downloads.
5. Keep the terminal open while working. The launcher starts its own ComfyUI and opens [local Formcast AI](http://127.0.0.1:8198/api/formcast/). Use **Start-Formcast.cmd** for every subsequent session. It reuses the verified checkpoints.

Expected launcher path after extraction

```text
C:\AI\ComfyUI_windows_portable\Formcast-AI\Start-Formcast.cmd
```

## Make a figure

1. On the same computer open [local Figure Studio](http://127.0.0.1:8198/api/formcast/figures.html). Pick the SDXL checkpoint. Describe one subject, stance, proportions, clothes and expression. Try “Full-length traveling archivist, feet apart, calm expression, short hooded cape, holding a closed book against the chest, plain white background.”
2. Choose a single front view for a first test. Select **Generate references**. If you try a four-view sheet, correct the dividers and angle labels. Skip views that change the pose or repeat another side. A model may miss a character likeness. Save any PNG you want to keep.
3. Choose **Build in Formcast**. Inspect the cutouts around hands, hair and props. If you already have a .formcast file, you can start here by using **Studio → Open project** in local Formcast AI.
4. Follow the shape steps below. You can also open the [public Figure Studio](https://bftsystems.github.io/StudioShelf/apps/formcast/figures.html) on the same PC and select **Open in Windows AI**. That moves the brief to the running companion. On a phone, save the brief as a file and open it on your PC. The loopback address always points to the device running the browser.

For optional suggestions in PrintDoctor, FloorScan and the organizer assistant, run Ollama on this computer at 127.0.0.1 port 11434. Choose a model you already installed with vision support for image requests. Neither generation stage requires Ollama.

## Generate and export a shape

1. Select **Generate with AI** below Model settings. The included chess knight starts as a silhouette preview. The GPU runs only when you choose **Generate shape**.
2. Use **Draft** for your first run. The preview tiles show the actual input crops. The AI uses the front image and whichever of right, back and left you select. Choose Skip for any unreliable side image. The checkpoint has no top, bottom or diagonal input slots.
3. Inspect the result from all angles. Try another seed if the back is wrong. Reuse the displayed seed with the same views for a similar result at another detail level. Choose **Standard** or **Fine** for the final mesh.
4. Select a print orientation before sizing. Adjust smoothing, remove unwanted small pieces, or trim the bottom. A lot of smoothing can soften small details. Turn off **Keep largest piece** if separate parts disappear. The size defaults to 100 mm on the longest axis. Enter a known measurement or unlock the chain for independent dimensions.
5. Use **Export STL** or its adjacent menu for 3MF and OBJ. 3MF stores millimeter units. Import STL or OBJ in millimeters. Inspect the layer preview in your slicer, including thin features, supports, overhangs, scale and first-layer contact. A closed mesh does not guarantee a successful physical print.
6. Export before changing the source images, starting another generation or closing this tab. The current AI field lives in memory. Stop the local process with Ctrl+C in the terminal.

## Studio upgrades

- Open **Studio** in the page header. Save an editable .formcast project, reopen a web project, inspect silhouette agreement, compare mesh snapshots and transfer a copy to local Print Prep. Keep the local server running during a transfer. The project includes working photos and can be large.
- Pick one, two or four versions in **Generate with AI**. Four runs use consecutive seeds and run sequentially. Try Draft first. Choose a depth preview to inspect it in 3D. On a machine with limited VRAM, close other GPU-heavy programs first. A batch takes additional time.
- **Refine current** is available on a recent AI result below 256. It sends the selected cached latent directly to the finer VAE decoder without another sampling pass. This can reduce grid artifacts. Details missing from the shape may still be absent.
- **Blend region** takes two versions at the same grid size and blends a 3D box from the donor into the current field. Inspect the join. It assumes alignment and does not perform a new region-conditioned sampling pass. Save the original before editing.
- The server keeps at most eight recent sampled or refined latents in CPU memory. Restarting clears them. The .formcast file saves the selected output field, not the server latent. Reopened versions remain usable for mesh export. The web edition can read the photo inputs from an AI project, but only the companion restores its AI field.
- **Estimated missing views** are projections from the current geometry. They are useful as reference renders. Use actual photos whenever possible. In the view inspector, match the mask to the shape and look for missing, extra or cropped regions. A high silhouette overlap does not establish true hidden geometry.
- The standard engine is Hunyuan3D 2mv. Optionally add the separately licensed [Tencent single-view model](https://huggingface.co/tencent/Hunyuan3D-2/tree/main/hunyuan3d-dit-v2-0). Review its model terms and use the file model.fp16.safetensors from hunyuan3d-dit-v2-0. Place it under models with the name hunyuan3d-dit-v2-0.safetensors. Restart the launcher. Choose the single-view engine to use the front crop only. The main launcher still requires the default multiview model.
- For machine parts, use **Design by measurement** with a measured bore, clearance and fit test. The local Workshop includes the same tools as the website. Its header returns to Formcast. The three classic tools link to your public website.

## Optional photogrammetry

1. Install a separate CUDA-enabled [COLMAP](https://colmap.github.io/install.html) build with dense reconstruction. Check its [automatic reconstruction options](https://colmap.github.io/cli.html). The photo-scan launcher is independent of the generative model.
2. Use a fresh folder of overlapping photographs of a stationary subject. Move the camera around several levels, with even lighting, sharp textures and consistent focus. A few orthogonal views are usually insufficient for this workflow. Glossy, transparent and plain subjects are difficult.
3. Run Photo-Scan.cmd. If prompted, provide the installed colmap.exe, then the image folder. Choose MEDIUM first. Results are written to a new timestamped folder beside the images. The original image files are left in place.
4. Inspect the reconstructed mesh. Remove any background and loose geometry in a mesh editor as needed. Choose a meshed PLY in Print Prep. A fused point cloud lacks faces. Choose a known length, then check scaling, cavities and detail before slicing.

## Your photos

The first import replaces the sample. Use a clear, centered photograph with the entire subject visible. For multi-view results keep pose, scale, lighting and appearance consistent. Match the side labels to the camera positions. Select **Cutouts** and then an image to correct any mask that clips hair, handles or other thin parts. The AI uses the corrected mask and recenters each cutout on white with a margin. Alignment offsets apply to silhouette reconstruction only.

For figurines or illustrations, generative mode can invent plausible hidden geometry. For a part that must fit an assembly, measure all critical surfaces. Use silhouette mode for all six orthogonal views, turn off cross-section rounding for square objects, and finish functional interfaces in CAD. No mode can deduce exact internal dimensions from the outside.

## How the engine works

The launcher uses the portable embedded Python, a private input directory, an offline ComfyUI instance on loopback port 8198, and the additional search paths in `paths.yaml`. The launcher loads this folder's extension without copying it into your main installation. The standard ComfyUI interface remains separate.

The frontend submits a local ComfyUI graph with an image-only checkpoint, CLIP vision encoders, multi-view conditioning, a 3,072-token latent and a flow sampler. The VAE decodes a volume. The included FormcastPrintField node maps it to Z-up coordinates and returns the quantized surface field to the page. The browser extracts a mesh, checks edge pairing and exports the selected geometry. This package focuses on shapes and omits texture generation.

| Preset | Steps | Decode resolution |
| --- | ---: | ---: |
| Draft | 14 | 128 |
| Standard | 20 | 192 |
| Fine | 28 | 256 |

The launcher uses a local address only. Do not expose the ComfyUI server to the internet. The AI uses local image crops. They go into a temporary session folder under `runtime` and are removed on normal shutdown. After a crash or a forced stop, leftover session files may remain there. The runtime folder also holds ComfyUI state and logs. Avoid cloud-synced folders for private photos. Keep `models` and `runtime` out of your public repository.

## Troubleshooting

- **No module named 'start'.** In early v3 copies the embedded Python interpreter can miss the launcher beside the installer. Close the installer and [download the one-file fix](https://bftsystems.github.io/StudioShelf/downloads/Formcast-Installer-Fix.zip). Extract it and replace only `install_figure.py` inside the existing **Formcast-AI** directory beside `start.py`. Windows may display these Python files as **install_figure** and **start**. Run **Install-Figure-Model.cmd** again. Look for the SDXL download prompt. The full Windows download already includes this change. If `start.py` is actually missing, extract the full package into a fresh folder.
- **No CUDA device.** Check that Windows detects your NVIDIA card, your NVIDIA driver is current and you extracted the NVIDIA x64 package.
- **Download stalled.** Run the launcher again to resume a partial transfer when supported. For a manual install, download the [exact model file](https://huggingface.co/tencent/Hunyuan3D-2mv/resolve/3a761b539b29fe4ff64714813aa9560fd66f5de0/hunyuan3d-dit-v2-mv/model.fp16.safetensors) and save it as `Formcast-AI\models\hunyuan3d-dit-v2-mv.safetensors`. It also recognizes the same filename in the portable ComfyUI checkpoints folder. Avoid the turbo and single-view variants for this workflow.
- **Verification failed.** The expected file is 4,928,151,562 bytes. Compare against the [official file details](https://huggingface.co/tencent/Hunyuan3D-2mv/blob/main/hunyuan3d-dit-v2-mv/model.fp16.safetensors). Move a mismatched file aside before trying again. The launcher does not overwrite a mismatched completed file.
- **Missing nodes or unknown flags.** Use a current NVIDIA Windows Portable release. This integration was checked against ComfyUI 0.50.0. Check the terminal for errors loading `formcast_bridge`.
- **Port in use.** If a Formcast instance is already running, open its local URL. Otherwise close the earlier session before restarting.
- **Out of GPU memory.** Close other GPU-heavy software. Restart and try one front view at Draft. The time and peak memory depend on your GPU, driver and available memory.
- **Misshapen result.** Check the crops and angle assignments. Try the front view alone, then add the clearest side. A different seed can help. Use the orientation menu if the model is lying on its side.
- **Missing image model.** Restart the companion after installing SDXL. The manual [SDXL base checkpoint](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/462165984030d82259a11f4367a4eed129e94a7b/sd_xl_base_1.0.safetensors) belongs in `Formcast-AI\models` with its original name. It should be 6,938,078,334 bytes. Run Install-Figure-Model.cmd to verify it.
- **Lost the result after refreshing.** Reopen a downloaded .formcast project or generate again. The latent cache is temporary.

## Validation and references

ComfyUI 0.50.0 on Linux CPU loaded the bridge and validated SDXL and one- and four-view shape graphs. Test fixtures exercised generation, refinement, regional blending and handoff to Print Prep. A synthetic test volume exercised the local queue, field transfer, mesh worker, orientation and file downloads. STL, OBJ and 3MF reopened as closed meshes with matching dimensions. The download code was tested with small local files, including a resumed transfer and a wrong-file check. Windows launch, actual CUDA generation with the full weights, visual fidelity and physical printing remain unverified.

The package includes Formcast and its local bridge. ComfyUI and the Tencent and SDXL models are separate downloads. Attribution and licenses for the bundled web libraries and cutout model are under About.

- [ComfyUI's Hunyuan3D workflow guide](https://docs.comfy.org/tutorials/3d/hunyuan3D-2)
- [Official Tencent Hunyuan3D-2mv model and terms](https://huggingface.co/tencent/Hunyuan3D-2mv)
- [ComfyUI Windows Portable](https://docs.comfy.org/installation/comfyui_portable_windows)
- [ComfyUI server routes](https://docs.comfy.org/development/comfyui-server/comms_routes)
