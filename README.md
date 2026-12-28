# Studio Shelf

A static GitHub Pages site with one home page and three tools.

| Tool | Page in this repository |
| --- | --- |
| Home | `index.html` |
| Partwright | `apps/partwright/index.html` |
| Story Lantern Studio | `apps/story-lantern/index.html` |
| Cylindrical Lithophane Studio | `apps/cylindrical-lithophane/index.html` |

## Publish

1. Extract the ZIP. The folder containing this README is the top level of the site.
2. In your GitHub repository, choose **Code → Add file → Upload files**. From a desktop file manager, drag in the extracted folder's contents, including the whole `apps` folder. Include `.nojekyll` if your file manager shows hidden files. Commit to `main`. Check that `index.html`, `shelf.css`, and `apps` appear together in the repository.
3. In **Settings → Pages**, set the source to **Deploy from a branch**, then select `main` and `/(root)`. If you already publish from there, committing the files redeploys the site.
4. Use **Visit site** on the Pages settings screen when deployment is complete. A repository named `partwright` will use the default address `https://YOUR-USERNAME.github.io/partwright/`.

If you previously uploaded Partwright at the repository root, the new home page takes its place. The full Partwright app lives in `apps/partwright/`. The upload can replace the root home page on your branch.

[GitHub Pages publishing documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Add an app later

1. Create an app folder such as `apps/my-new-tool/`. Put its main HTML in `apps/my-new-tool/index.html` and keep its companion files in their relative locations.
2. Open the root `index.html`. Copy one of the list items inside `<ul class="apps">` and update the new card's title, description, and relative link. For example, change the card's link to `href="./apps/my-new-tool/"`.
3. Commit the new files and edited home page to the branch that Pages publishes. When the deployment finishes, open the new card from the live home page.

Use relative paths beginning with `./` from the home page so links also work when your site lives under a repository name in the URL.

## Preview on your computer

From the extracted folder run `python3 -m http.server 8000` and open `http://localhost:8000/`. This serves the JavaScript modules and worker that Partwright uses.
