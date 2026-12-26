# TEMPORAL (#736): apunta cada FFmpeg que lanza Python, y cómo acabó.
import json, os, subprocess, time
_D = os.environ.get("TMP736")
def _apunta(**k):
    try:
        with open(_D, "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.time(), "de": os.getpid(), **k}) + "\n")
    except OSError:
        pass
if _D:
    class Popen(subprocess.Popen):
        def __init__(self, args, *a, **k):
            super().__init__(args, *a, **k)
            self._ff = isinstance(args, list) and args and args[0] == "ffmpeg"
            if self._ff:
                _apunta(que="nace", pid=self.pid, fin=str(args[-1])[-60:])
        def wait(self, *a, **k):
            r = super().wait(*a, **k)
            if self._ff:
                self._ff = False
                _apunta(que="acaba", pid=self.pid, codigo=r)
            return r
        def kill(self):
            _apunta(que="python.kill", pid=self.pid)
            super().kill()
    subprocess.Popen = Popen
