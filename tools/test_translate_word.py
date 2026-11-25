import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import translate_word


class TranslateWordTest(unittest.TestCase):
    def lookup(self, word, oxford_entry):
        commands_seen = []

        def browser(_session, command, *args, **kwargs):
            commands_seen.append(command)
            if command == "close":
                return ""
            self.assertEqual((command, *args), ("batch", "--json", "--bail"))
            commands = json.loads(kwargs["stdin"])
            self.assertEqual(commands[0], ["open"])
            url = f"https://www.oxfordlearnersdictionaries.com/definition/english/{word}?q={word}"
            self.assertIn(json.dumps(url), commands[1][1])
            self.assertIn(".sense .def", commands[2][2])
            self.assertLess(kwargs["timeout"] + 4, 35)
            if isinstance(oxford_entry, RuntimeError):
                raise oxford_entry
            return json.dumps([{"result": {"result": oxford_entry}}])

        stdout = io.StringIO()
        with (
            patch("sys.argv", ["translate_word.py", word]),
            patch("translate_word.shutil.which", return_value="agent-browser"),
            patch("translate_word.browser", side_effect=browser),
            redirect_stdout(stdout),
        ):
            self.assertEqual(translate_word.main(), 0)
        self.assertEqual(commands_seen, ["batch", "close"])
        return json.loads(stdout.getvalue())

    def test_oxford_supplies_english_definition_and_example(self):
        result = self.lookup("hello", {"word": "hello", "definition_en": "a greeting", "example": "Hello John, how are you?"})
        self.assertEqual(result["oxford"]["definition_en"], "a greeting")
        self.assertEqual(result["sentence"], "Hello John, how are you?")
        self.assertEqual(result["sentence_source"], result["oxford"]["url"])

    def test_oxford_can_have_definition_without_example(self):
        result = self.lookup("hello", {"word": "hello", "definition_en": "a greeting"})
        self.assertEqual(result["oxford"]["definition_en"], "a greeting")
        self.assertEqual(result["sentence_status"], "no_example")
        self.assertNotIn("sentence", result)

    def test_oxford_redirect_does_not_borrow_example_or_pronunciation(self):
        result = self.lookup("trees", {"word": "tree", "example": "A tree.", "ipa_uk": "/triː/"})
        self.assertEqual(result["oxford"]["status"], "no_exact_entry")
        self.assertEqual(result["sentence_status"], "no_exact_entry")
        self.assertNotIn("sentence", result)
        self.assertNotIn("ipa_uk", result["oxford"])

    def test_oxford_unavailable_is_not_reported_as_no_match(self):
        for entry in ({"word": None}, {"word": "hello", "definition_en": None}, RuntimeError("Timed out")):
            with self.subTest(entry=entry):
                self.assertEqual(self.lookup("hello", entry)["oxford"]["status"], "unavailable")

    def test_oxford_no_entry_page_is_reported_as_no_match(self):
        self.assertEqual(self.lookup("hello", {"word": None, "no_entry": True})["oxford"]["status"], "no_exact_entry")

    def test_existing_second_mp3_is_preserved_and_new_first_file_rolls_back(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            existing = directory / "hello-us.mp3"
            existing.write_bytes(b"existing")
            with self.assertRaises(FileExistsError):
                translate_word.save_audio(directory, "hello", {"uk": b"new", "us": b"new"})
            self.assertEqual(existing.read_bytes(), b"existing")
            self.assertFalse((directory / "hello-uk.mp3").exists())


if __name__ == "__main__":
    unittest.main()
