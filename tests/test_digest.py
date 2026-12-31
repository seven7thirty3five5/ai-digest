import os
import re
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class DigestTest(unittest.TestCase):
    def setUp(self):
        scratch = self.enterContext(tempfile.TemporaryDirectory())
        self.bin_dir = Path(scratch) / "bin"
        self.bin_dir.mkdir()
        (self.bin_dir / "codex").symlink_to(ROOT / "tests/fixtures/codex")
        self.output_dir = Path(scratch) / "editions"
        self.output_dir.mkdir()

    def run_digest(self, scenario):
        (self.bin_dir / "scenario").write_text(scenario)
        env = dict(os.environ, PATH=str(self.bin_dir) + os.pathsep + os.defpath)
        for name in (
            "OPENAI_API_KEY", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN",
            "OPENAI_BASE_URL", "CODEX_HOME", "HTTPS_PROXY", "ALL_PROXY",
        ):
            env[name] = "offline-test-override"
        return subprocess.run(
            [str(ROOT / "scripts/digest"), "--output-dir", str(self.output_dir)],
            env=env, text=True, capture_output=True, timeout=10,
        )

    def read_edition(self):
        [edition] = self.output_dir.iterdir()
        contents = edition.read_text()
        window = re.search(r"Window \(UTC\): (\S+) to (\S+)\.", contents)
        self.assertIsNotNone(window)
        start, end = (datetime.fromisoformat(stamp) for stamp in window.groups())
        self.assertEqual(end - start, timedelta(hours=24))
        self.assertEqual(edition.name, f"{end.date()}.md")
        return contents

    def test_mixed_coverage(self):
        run = self.run_digest("mixed")
        self.assertEqual(run.returncode, 0, run.stderr)
        contents = self.read_edition()
        self.assertIn("## Profiling tool adds local traces", contents)
        self.assertIn("## Builders compare model evaluation sets", contents)
        self.assertNotIn("## Local tracing release", contents)
        self.assertIn("[Discussion](<https://news.ycombinator.com/item?id=123>)", contents)
        self.assertIn(
            "[Primary source](<https://example.com/tool/releases?v=2&amp;platform=linux>)",
            contents,
        )
        self.assertIn("No usable X discussion evidence in this edition.", contents)

    def test_quiet_edition(self):
        run = self.run_digest("quiet")
        self.assertEqual(run.returncode, 0, run.stderr)
        contents = self.read_edition()
        self.assertIn("No qualifying discussions in this window.", contents)
        self.assertNotIn("\n## ", contents)

    def test_restricted_invocation(self):
        run = self.run_digest("invocation")
        self.assertEqual(run.returncode, 0, run.stderr)

    def test_recovered_connection_publishes_a_valid_edition(self):
        for scenario in ("reconnect", "transport_warning"):
            with self.subTest(scenario=scenario):
                run = self.run_digest(scenario)
                self.assertEqual(run.returncode, 0, run.stderr)
                edition = Path(run.stdout.strip())
                self.assertIn("## Profiling tool adds local traces", edition.read_text())

    def test_unicode_separators_in_web_results(self):
        run = self.run_digest("unicode_result")
        self.assertEqual(run.returncode, 0, run.stderr)
        contents = self.read_edition()
        self.assertIn("[Discussion](<https://news.ycombinator.com/item?id=123>)", contents)

    def test_tool_wrappers_allow_ordinary_search_sequences(self):
        for scenario in ("exec_before_search", "empty_exec", "wait_for_search"):
            with self.subTest(scenario=scenario):
                run = self.run_digest(scenario)
                self.assertEqual(run.returncode, 0, run.stderr)
                edition = Path(run.stdout.strip()).read_text()
                self.assertIn("[Discussion](<https://news.ycombinator.com/item?id=123>)", edition)

    def test_failures_preserve_the_previous_edition(self):
        run = self.run_digest("mixed")
        self.assertEqual(run.returncode, 0, run.stderr)
        [prior] = self.output_dir.iterdir()
        previous_bytes = prior.read_bytes()
        for scenario, diagnostic in (
            ("missing_url", "citation URL is missing"),
            ("unsupported_url", "absent from web-tool evidence"),
            ("query_only", "no observable web result or opened page URLs"),
            ("stale_discussion", "outside the edition's time window"),
            ("malformed_draft", "invalid or incomplete"),
            ("malformed_event", "invalid or incomplete"),
            ("incomplete_turn", "invalid or incomplete"),
            ("search_error", "Codex live search failed"),
            ("unexpected_error", "invalid or incomplete"),
            ("unexpected_error_item", "invalid or incomplete"),
            ("unexpected_tool", "invalid or incomplete"),
            ("command_execution", "invalid or incomplete"),
            ("file_change", "invalid or incomplete"),
            ("mcp_tool_call", "invalid or incomplete"),
            ("cli_error", "Codex live search failed"),
            ("api_login", "Sign in with ChatGPT"),
        ):
            with self.subTest(scenario=scenario):
                run = self.run_digest(scenario)
                self.assertNotEqual(run.returncode, 0)
                self.assertIn(diagnostic, run.stderr)
                self.assertNotIn("fake private diagnostics", run.stderr)
                self.assertEqual(list(self.output_dir.iterdir()), [prior])
                self.assertEqual(prior.read_bytes(), previous_bytes)

    def test_citation_failure_leaves_an_empty_directory(self):
        run = self.run_digest("unsupported_url")
        self.assertNotEqual(run.returncode, 0)
        self.assertEqual(list(self.output_dir.iterdir()), [])

    def test_successful_rerun_replaces_only_its_target(self):
        today = datetime.now(timezone.utc).date()
        existing = {
            self.output_dir / f"{today + timedelta(days=offset)}.md": f"prior {offset}\n"
            for offset in (-1, 0, 1)
        }
        for path, contents in existing.items():
            path.write_text(contents)
        run = self.run_digest("mixed")
        self.assertEqual(run.returncode, 0, run.stderr)
        target = Path(run.stdout.strip())
        self.assertIn(target, existing)
        self.assertEqual(set(self.output_dir.iterdir()), set(existing))
        self.assertIn("## Profiling tool adds local traces", target.read_text())
        for path, contents in existing.items():
            if path != target:
                self.assertEqual(path.read_text(), contents)

    def test_model_text_cannot_insert_markup(self):
        run = self.run_digest("untrusted_markup")
        self.assertEqual(run.returncode, 0, run.stderr)
        contents = self.read_edition()
        self.assertNotIn("](https://unobserved.example)", contents)
        self.assertNotIn("<img src=x>", contents)
        self.assertIn(r"\[a trap\]", contents)


if __name__ == "__main__":
    unittest.main()
