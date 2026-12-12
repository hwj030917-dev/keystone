import subprocess, os, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SHOTS = os.path.join(ROOT, 'shots')
TMP = os.path.join(SHOTS, 'vid')
os.makedirs(TMP, exist_ok=True)
FONT = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf'
W, H, FPS = 1920, 1200, 30


def cap(name, text):
    p = os.path.join(TMP, name + '.txt')
    open(p, 'w').write(text)
    return p


def scene(idx, img, seconds, caption, zoom=0.00010, fade=0.6):
    frames = int(seconds * FPS)
    vf = [
        f"scale={W - 150}:-1",
        f"pad={W}:{H}:(ow-iw)/2:40:color=0x0b0a09",
        f"zoompan=z='min(1+{zoom}*on,1.035)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={W}x{H}:fps={FPS}",
        f"drawbox=x=0:y={H - 92}:w={W}:h=92:color=0x0b0a09:t=fill",
        f"drawtext=fontfile={FONT}:textfile={cap('c' + str(idx), caption)}:fontcolor=0xEDE7DA:fontsize=31:expansion=none:x=110:y={H - 66}",
        f"fade=t=in:st=0:d={fade}",
        f"fade=t=out:st={seconds - fade}:d={fade}",
    ]
    out = os.path.join(TMP, f'scene{idx}.mp4')
    subprocess.run(['ffmpeg', '-y', '-loop', '1', '-t', str(seconds), '-i', img,
                    '-vf', ','.join(vf), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
                    '-pix_fmt', 'yuv420p', '-r', str(FPS), out], check=True, capture_output=True)
    return out


def card(idx, seconds, title, sub, small, bg='0x0b0a09', fg='0xF3EEE2', accent='0xC2552C'):
    vf = (
        f"drawbox=x=0:y=0:w={W}:h={H}:color={bg}:t=fill,"
        f"drawtext=fontfile={FONT}:textfile={cap('t' + str(idx), title)}:fontcolor={fg}:fontsize=104:expansion=none:x=(w-text_w)/2:y=430,"
        f"drawtext=fontfile={FONT}:textfile={cap('s' + str(idx), sub)}:fontcolor=0xA79C8A:fontsize=36:expansion=none:x=(w-text_w)/2:y=580,"
        f"drawtext=fontfile={FONT}:textfile={cap('m' + str(idx), small)}:fontcolor={accent}:fontsize=26:expansion=none:x=(w-text_w)/2:y=650,"
        f"fade=t=in:st=0:d=0.5,fade=t=out:st={seconds - 0.7}:d=0.7"
    )
    out = os.path.join(TMP, f'card{idx}.mp4')
    subprocess.run(['ffmpeg', '-y', '-f', 'lavfi', '-i', f'color=c={bg}:s={W}x{H}:d={seconds}:r={FPS}',
                    '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
                    '-pix_fmt', 'yuv420p', out], check=True, capture_output=True)
    return out


def compose(scenes, out_name):
    concat = os.path.join(TMP, 'list.txt')
    with open(concat, 'w') as f:
        for s in scenes:
            f.write(f"file '{s}'\n")
    final = os.path.join(ROOT, out_name)
    subprocess.run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', concat,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
                    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', final],
                   check=True, capture_output=True)
    print('OK', final, os.path.getsize(final))


if __name__ == '__main__':
    print('library only')
