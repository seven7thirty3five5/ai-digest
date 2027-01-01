# ai-digest

A daily digest for AI builders covering models, tools, practical research, and how people build with AI.

## Read the digest locally

Use Node 24. Install the reader's dependencies from the repository root.

```sh
npm --prefix site ci
```

Build and preview the bundled sample editions on your machine.

```sh
DIGEST_DEMO=1 npm --prefix site run build
npm --prefix site run preview -- --host 127.0.0.1
```

Open http://127.0.0.1:4321/ for the latest edition. The archive lists every edition with a dated permalink. Stop the preview with `npm --prefix site run preview -- stop`.

To build from existing editions, use the absolute path to the directory containing your `YYYY-MM-DD.md` files.

```sh
DIGEST_EDITIONS_DIR="$PWD/editions" npm --prefix site run build
```

Set one of `DIGEST_DEMO=1` and `DIGEST_EDITIONS_DIR` per build. The reader uses regular dated files directly inside the selected directory. It writes static HTML and CSS to `site/dist/`.

The default base path is `/`. To serve the reader at a subpath, use the same `DIGEST_BASE_PATH` for build and preview. The base path works with either input mode.

```sh
DIGEST_DEMO=1 DIGEST_BASE_PATH=/ai-digest npm --prefix site run build
DIGEST_BASE_PATH=/ai-digest npm --prefix site run preview -- --host 127.0.0.1
```

Open http://127.0.0.1:4321/ai-digest/. On a static file host, mount the contents of `site/dist/` at the configured base path and serve each directory's `index.html`.

## Generate an edition locally

Use Python 3.11 or newer and a compatible Codex CLI (tested with 0.180.0). The runner uses the CLI's default local ChatGPT credential store and requires live web search access. Run `codex login` interactively if you need to sign in with ChatGPT. Live runs use your ChatGPT plan allowance.

```sh
./scripts/digest --output-dir ./editions
```

The command prints the path to a `YYYY-MM-DD.md` file named for the UTC date at the start of the run. Each edition covers the preceding 24 hours and contains up to five distinct stories. A successful rerun can atomically replace that date's file. If the CLI fails or its web events cannot support the draft's citations, the command exits with an error and preserves earlier editions.

The digest searches public discussions broadly, with separate searches for Hacker News and X. Search may miss recent, protected, or otherwise inaccessible discussions. The edition reports when it has no usable Hacker News or X evidence. If search yields inspectable results and none qualify, the edition says so.

## Verify offline

From the repository root, run `npm --prefix site ci` and then `./scripts/check`. The check runs the generator tests with the fake Codex binary and builds the static reader against test data. Once dependencies are installed, the check needs no network access or sign-in.

To inspect example editions from the generator, run the following from the same directory.

```sh
digest_example=$(mktemp -d)
mkdir "$digest_example/bin"
ln -s "$PWD/tests/fixtures/codex" "$digest_example/bin/codex"

printf '%s\n' mixed > "$digest_example/bin/scenario"
PATH="$digest_example/bin:$PATH" ./scripts/digest --output-dir "$digest_example/mixed"

printf '%s\n' quiet > "$digest_example/bin/scenario"
PATH="$digest_example/bin:$PATH" ./scripts/digest --output-dir "$digest_example/quiet"

cat "$digest_example"/mixed/*.md "$digest_example"/quiet/*.md
```

## Check live search separately

With the real Codex CLI on `PATH` and your ChatGPT sign-in active, run one edition in a fresh directory.

```sh
./scripts/digest --output-dir "$(mktemp -d)"
```

Open the printed file. Check the UTC window, and open the cited discussions to verify that they support the summaries. For a quiet edition, check the coverage note and the explicit quiet message. The runner requires observable web-tool URLs before publishing, including for a quiet edition.
