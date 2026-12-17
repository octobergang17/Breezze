"""Exercise Recap's real Room queries against the exported Android schema."""

import json
from pathlib import Path
import re
import sqlite3
import unittest

APP = Path(__file__).resolve().parents[1] / "app"
DAO = (APP / "src/main/kotlin/com/convx/music/db/DatabaseDao.kt").read_text()
SCHEMA = APP / "schemas/com.convx.music.db.InternalDatabase/40.json"


class RecapQueriesTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        for table in json.loads(SCHEMA.read_text())["database"]["entities"]:
            self.db.execute(table["createSql"].replace("${TABLE_NAME}", table["tableName"]))

    def query(self, name, *, offset=0, limit=-1):
        source = DAO.split(f"fun {name}(", 1)[0].rsplit("@Query(", 1)[1]
        sql = re.search(r'"""(.*?)"""|"(.*?)"', source, re.DOTALL)
        # Rolling rankings use an exclusive start, aggregate counts an inclusive start.
        start = 999 if name.startswith("mostPlayed") else 1000
        return self.db.execute(sql[1] or sql[2], {
            "fromTimeStamp": start, "toTimeStamp": 1999, "limit": limit, "offset": offset,
        }).fetchall()

    def test_annual_ranking_retains_unmapped_songs_and_counts_each_event_once(self):
        self.db.executescript("""
            INSERT INTO song (id, title, duration, liked, totalPlayTime, isLocal)
                VALUES ('a', 'A', 90, 0, 0, 1), ('b', 'B', 90, 0, 0, 0);
            INSERT INTO artist (id, name, lastUpdateTime) VALUES ('x', 'Guest', 0), ('y', 'Lead', 0);
            INSERT INTO song_artist_map VALUES ('b', 'x', 1), ('b', 'y', 0);
            INSERT INTO album (id, title, songCount, duration, lastUpdateTime)
                VALUES ('z', 'Z', 1, 90, 0);
            INSERT INTO song_album_map VALUES ('b', 'z', 0);
            INSERT INTO event (songId, timestamp, playTime) VALUES
                ('b', 999, 9000), ('a', 1000, 3000), ('b', 1200, 1000),
                ('b', 1999, 2000), ('b', 2000, 9000);
        """)
        songs = self.query("mostPlayedSongsStats")
        self.assertEqual([row["id"] for row in songs], ["a", "b"])
        self.assertIsNone(songs[0]["thumbnailUrl"])
        self.assertIsNone(songs[0]["artistName"])
        self.assertEqual(songs[1]["artistName"], "Lead")
        self.assertEqual(songs[1]["songCountListened"], 2)
        self.assertEqual(songs[1]["timeListened"], 3000)
        self.assertEqual(self.query("mostPlayedSongsStats", offset=1, limit=1)[0]["id"], "b")
        self.assertEqual(self.query("getTotalPlayTimeInRange")[0][0], 6000)
        self.assertEqual(self.query("getUniqueSongCountInRange")[0][0], 2)
        self.assertEqual(self.query("getUniqueArtistCountInRange")[0][0], 2)
        self.assertEqual(self.query("getUniqueAlbumCountInRange")[0][0], 1)
        self.assertEqual([row["id"] for row in self.query("mostPlayedArtists")], ["x", "y"])
        self.assertEqual(self.query("mostPlayedAlbums")[0]["timeListened"], 3000)

    def test_deleted_history_yields_no_ranked_tracks(self):
        self.db.executescript("""
            INSERT INTO song (id, title, duration, liked, totalPlayTime)
                VALUES ('a', 'A', 90, 0, 12000);
            INSERT INTO event (songId, timestamp, playTime) VALUES ('a', 1400, 12000);
            DELETE FROM event;
        """)
        self.assertFalse(self.query("mostPlayedSongsStats"))
        self.assertEqual(self.query("getUniqueSongCountInRange")[0][0], 0)
        self.assertIsNone(self.query("getTotalPlayTimeInRange")[0][0])


if __name__ == "__main__":
    unittest.main()
