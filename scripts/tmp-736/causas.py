# TEMPORAL (#736): con qué código y qué texto acaba el FFmpeg que codifica según lo que le pase.
import os, subprocess, sys, tempfile, time
os.chdir(tempfile.mkdtemp())
F = ["ffmpeg", "-nostdin", "-y", "-v", "error"]
subprocess.run([*F, "-f", "lavfi", "-i", "testsrc2=s=720x1280:r=24:d=4", "-c:v", "utvideo", "-pix_fmt", "yuv420p", "e.mkv"], check=True)
COD = ["-progress", "pipe:1", "-nostats", "-copyts", "-f", "matroska", "-i", "pipe:0", "-filter_complex", "[0:v]setpts=PTS-STARTPTS[vout]", "-map", "[vout]"]
def corre(nombre, codec=("-c:v", "libx264", "-crf", "18"), destino="s.mp4", hace=None, lee=True, entrada=None):
    e = open("e.mkv", "rb") if entrada is None else entrada
    p = subprocess.Popen([*F, *COD, *codec, "-an", destino], stdin=e, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if hace: hace(p)
    if lee: out = p.stdout.read()
    err = p.stderr.read(); p.wait()
    print(f"{nombre}: codigo={p.returncode} ({p.returncode & 0xffffffff:#x}) stderr={err.decode(errors='replace').strip()[:300]!r}", flush=True)
def espera(f):
    def g(p): time.sleep(.4); f(p)
    return g
corre("normal")
corre("kill de Python", hace=espera(lambda p: p.kill()))
corre("process.kill de Node", hace=espera(lambda p: subprocess.run(["node", "-e", f"process.kill({p.pid})"])))
if os.name == "nt":
    corre("taskkill /T /F", hace=espera(lambda p: subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True)))
corre("cerrar la tubería de -progress", hace=lambda p: p.stdout.close(), lee=False)
corre("nadie lee -progress y se cierra a mitad", hace=espera(lambda p: p.stdout.close()), lee=False)
corre("entrada cortada a la mitad", entrada=(lambda: (open("c.mkv", "wb").write(open("e.mkv", "rb").read()[:3_000_000]), open("c.mkv", "rb"))[1])())
corre("entrada vacía", entrada=subprocess.DEVNULL)
corre("encoder que no existe", codec=("-c:v", "nada"))
corre("carpeta que no existe", destino="no/s.mp4")
if os.name == "nt":
    import ctypes
    k = ctypes.windll.kernel32; k.CreateFileW.restype = ctypes.c_void_p
    open("ocupado.mp4", "wb").close()
    h = k.CreateFileW("ocupado.mp4", 0x80000000, 0, None, 3, 0, None)
    corre("destino retenido por otro sin compartir", destino="ocupado.mp4")
    k.CloseHandle(ctypes.c_void_p(h))
    # Cuántos procesos nacen hasta que un pid que acabó vuelve a salir.
    for vuelta in range(5):
        viejos = set()
        for _ in range(5):
            p = subprocess.Popen(["cmd", "/c", "exit"]); viejos.add(p.pid); p.wait(); del p
        t = time.time(); rep = []
        for n in range(1, 400):
            p = subprocess.Popen(["cmd", "/c", "exit"]); pid = p.pid; p.wait(); del p
            if pid in viejos: rep.append(n); viejos.discard(pid)
            if not viejos: break
        print(f"pid reciclado, vuelta {vuelta}: tras {rep} procesos ({time.time() - t:.1f} s), quedan {len(viejos)} de 5", flush=True)
