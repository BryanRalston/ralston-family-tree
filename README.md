# Ralston Family Tree

A static family tree for the Ralston family and the families joined to it. Named people have sourced facts and, where we have them, photographs. Living people appear only as grey boxes labeled Living.

The public site is [bryanralston.github.io/ralston-family-tree](https://bryanralston.github.io/ralston-family-tree/).

## Look around

- **Tree** is the home page. Drag to pan, pinch or scroll to zoom, and click a name.
- **People** is an A–Z index of everyone who has a page.
- **Stories** holds four family stories that were checked against the records.
- **Sources** explains the confidence badges and why disagreements are left in view.

## Run it locally

The pages load `data/people.json` in the browser, so open them through a small web server rather than as files on disk:

```bash
python3 -m http.server 8000
```

Then visit `http://127.0.0.1:8000/`.

## Update the record

Replace `data/people.json`, `data/stories.json`, or files in `photos/`, and reload. The site does not compile the data. The field guide, the list of exclusions, and the known conflicts are in [`data/README.md`](data/README.md).

Do not add names, dates, or other details for living people. A living record is only `{id, name: "Living", living: true, parents?, spouses?, children?}`.

## Check

```bash
python3 scripts/check_site.py
```

That checks the data shape, that every photograph is present, that the tree places every person, and that the pages a browser needs are in the repository.

## Publishing

GitHub Actions (`.github/workflows/pages.yml`) publishes this folder when it runs on `main`. The site address is [bryanralston.github.io/ralston-family-tree](https://bryanralston.github.io/ralston-family-tree/). There is no analytics.

The workflow cannot turn Pages on by itself. An owner has to do it once:

1. Open [Settings → Pages](https://github.com/BryanRalston/ralston-family-tree/settings/pages) for this repository.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Re-run the failed **Deploy GitHub Pages** workflow (Actions tab → that workflow → Re-run failed jobs), or push any commit to `main`.

After that, pushes to `main` publish on their own.
