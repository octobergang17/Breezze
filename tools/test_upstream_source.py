"""Regression tests for the upstream source and build inventory."""
import importlib.util
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("audit-upstream-source.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class UpstreamSourceTest(unittest.TestCase):
    def test_model_copy_requires_both_paths_to_match_baseline(self):
        before = {"original": ("100644", "pinned")}
        after = {**before, "active": before["original"]}
        self.assertTrue(audit.pinned_copy(before, after, "original", "active"))
        for changed in ({"original"}, {"active"}, {"original", "active"}):
            drifted = {**after, **{path: ("100644", "changed") for path in changed}}
            self.assertFalse(audit.pinned_copy(before, drifted, "original", "active"))
        self.assertFalse(audit.pinned_copy(before, before, "original", "active"))

    def test_host_paths_respect_aliases_and_unused_includes(self):
        settings = """
            include(":host", ":shared", ":unused")
            include(":domain")
            project(":domain").projectDir = file("../../feature/playback/domain")
            // include(":comment")
        """
        builds = {
            "clients/kmp/host/build.gradle.kts": """
                implementation(project(":shared"))
                testImplementation(project(":unused"))
                // implementation(project(":unused"))
            """,
            "clients/kmp/shared/build.gradle.kts": 'api(project(":domain"))',
            "feature/playback/domain/build.gradle.kts": "",
            "clients/kmp/unused/build.gradle.kts": "",
        }
        projects = audit.gradle_projects("clients/kmp", settings, builds.__getitem__, [":host", ":shared"])
        self.assertEqual(projects[":domain"]["directory"], "feature/playback/domain")
        self.assertEqual(projects[":domain"]["reachable_from"], [":host", ":shared"])
        self.assertEqual(projects[":unused"]["reachable_from"], [])
        self.assertNotIn(":comment", projects)

    def test_replacing_license_or_notice_fails_audit(self):
        before, after = audit.blobs(audit.BASELINE), audit.blobs("HEAD")
        after["LICENSE"] = after["NOTICE"] = after["README.md"]
        output = StringIO()
        with patch.object(audit, "blobs", side_effect=[before, after]), \
                patch("sys.argv", ["audit"]), redirect_stdout(output):
            self.assertEqual(audit.main(), 1)
        self.assertIn("UPSTREAM LICENSE MISMATCH LICENSE", output.getvalue())
        self.assertIn("UPSTREAM NOTICE MISSING", output.getvalue())


if __name__ == "__main__":
    unittest.main()
