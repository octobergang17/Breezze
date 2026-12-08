# Convx development fixture (GPL-3.0)

The canonical source now resides at `upstream/convx/tools/network_storage_fixture.py`: the unmodified standalone Python WebDAV test server from [Convx](https://github.com/cosmictaserdev-creator/Convx/blob/00377fe3b6ff63dfaa8abb385c6035eb137a596f/tools/network_storage_fixture.py), upstream revision `00377fe3b6ff63dfaa8abb385c6035eb137a596f`. The original source, LICENSE and NOTICE are retained in the complete upstream/convx tree. The previously duplicated files in this directory have been removed. Copyright belongs to the upstream contributors; the fixture is distributed under GPL-3.0, under the same GPL-3.0 terms as the combined application.

The server is a separate development-only executable, communicates through ordinary HTTP, and is not linked/imported by Breezze or included in app bundles. Its use is voluntary. The Python test suite runs it in a separate loopback process using disposable credentials and temporary test files. Do not deploy this fixture or use real credentials: its default HTTP listener and credentials are for tests only.

Run the fixture contract tests:
```sh
python -m unittest discover -s tests -p 'test_convx_webdav_fixture.py'
```

This proves only the fixture's HTTP behavior, not Breezze's HTTPS/CORS client or physical media playback. App-specific WebDAV and SMB acceptance remain separate.
