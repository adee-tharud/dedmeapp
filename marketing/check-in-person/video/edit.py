"""Render the 20-second PearTap launch film using Pillow and the project's FFmpeg."""
import math
import os
import subprocess
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent
MARKETING = HERE.parents[1]
COMPOSITOR = MARKETING / 'peartap-promo/node_modules/@remotion/compositor-darwin-arm64'
SIZE = (1080, 1920)
FPS = 24
NAVY = '#152852'
FONT_DIR = Path('/System/Library/Fonts/Supplemental')
strip = Image.open(HERE / 'kitchen-scenes.png').convert('RGB')
panels = [strip.crop((round(i * strip.width / 3) + 2, 0,
                      round((i + 1) * strip.width / 3) - 2, strip.height)) for i in range(3)]
poster = Image.open(HERE.parent / 'peartap-introduction-closeup.png').convert('RGB')
phone = poster.crop((0, 563, 1080, 1350))
icon = Image.open(MARKETING / 'peartap-promo/public/check-in-reel/app-icon.png').convert('RGBA')

@lru_cache(None)
def font(name, size):
    return ImageFont.truetype(str(FONT_DIR / (name + '.ttf')), size)

def copy(img, xy, message, size, color='white', family='Arial', center=False):
    ImageDraw.Draw(img).multiline_text(xy, message, font=font(family,size), fill=color,
        spacing=7, anchor='ma' if center else 'la', align='center' if center else 'left')

def scene(n, elapsed):
    z = 1 + .012 * elapsed
    w, h = panels[n].size
    region = ((w-w/z)/2, (h-h/z)/2, (w+w/z)/2, (h+h/z)/2)
    img = ImageOps.fit(panels[n],SIZE,method=Image.Resampling.BICUBIC,centering=(.5,.45)) if not elapsed else ImageOps.fit(panels[n].crop(region), SIZE,method=Image.Resampling.BICUBIC)
    return Image.composite(Image.new('RGB',SIZE,'#071729'),img,shadow)

shadow = Image.new('L',(1,1920))
shadow.putdata([int(221*max(0,min(1,(y-880)/650))) for y in range(1920)])
shadow = shadow.resize(SIZE)
sky = Image.new('RGB',(1,1920))
sky.putdata([(int(235-56*y/1920),int(247-38*y/1920),int(255-15*y/1920)) for y in range(1920)])
sky = sky.resize(SIZE)

def render(t):
    if t < 4.25:
        img = scene(0,t)
        copy(img,(85,1080),'Who’s your\ncheck-in person?',103,family='Georgia')
        if t >= .45:
            line = 'Mine’s my sister.' if t < 1.75 else 'She’s usually up before I am.'
            copy(img,(88,1470),line,58)
    elif t < 5.75:
        img = sky.copy()
        copy(img,(84,245),'While the\nkettle’s on.',110,NAVY,'Georgia')
        scale = 1.48 + .055*(t-4.25)
        tile = phone.resize((round(1080*scale),round(phone.height*scale)),Image.Resampling.BICUBIC)
        img.paste(tile,(-190,715))
        copy(img,(84,548),'I check in.',65,NAVY)
    elif t < 8.25:
        img = sky.copy()
        copy(img,(84,245),'My daily\ncheck-in.',110,NAVY,'Georgia')
        draw = ImageDraw.Draw(img)
        checked = t >= 7.1
        press = 16*max(0,1-abs(t-7.02)/.14)
        for radius, color in [(377,'#D1E9FD'),(326,'#B8DAFC'),(270-press,'#FFFFFF')]:
            draw.ellipse((540-radius,1020-radius,540+radius,1020+radius),fill=color)
        copy(img,(540,850),'✓' if checked else '♡',94,'#217853' if checked else '#1A5FD5','Arial Unicode',True)
        copy(img,(540,1004),'I’m okay',73,NAVY,'Arial Bold',True)
        copy(img,(540,1118),'Checked in' if checked else 'Tap to check in',41,NAVY,center=True)
    elif t < 11.45:
        img = scene(1,t-8.25)
        copy(img,(85,1260),'If I forget,\nPearTap reminds me.',77,family='Georgia')
    elif t < 16.65:
        img = scene(2,t-11.45)
        line = 'Still overdue after\nboth reminders?' if t < 13.65 else 'It asks my sister\nto check on me.'
        copy(img,(85,1240),line,83,family='Georgia')
    else:
        img = sky.copy()
        tile = icon.resize((170,170),Image.Resampling.LANCZOS)
        mask = Image.new('L',tile.size)
        ImageDraw.Draw(mask).rounded_rectangle((0,0,169,169),radius=38,fill=255)
        img.paste(tile,(455,525),mask)
        copy(img,(540,765),'PearTap',146,NAVY,'Georgia',True)
        copy(img,(540,1010),'A daily check-in for people\nwho live alone.',62,NAVY,center=True)
    return img

if __name__ == '__main__':
    args = [str(COMPOSITOR/'ffmpeg'),'-loglevel','error','-y','-f','image2pipe','-framerate',str(FPS),'-c:v','mjpeg','-i','pipe:0','-i',str(HERE/'narration-and-score.wav'),'-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-c:a','aac','-b:a','144k','-movflags','+faststart',str(HERE/'PearTap-Mines-My-Sister.mp4')]
    with subprocess.Popen(args,stdin=subprocess.PIPE,env={**os.environ,'DYLD_LIBRARY_PATH':str(COMPOSITOR)}) as proc:
        for frame in range(20*FPS):
            render(frame/FPS).save(proc.stdin,format='JPEG',quality=93)
        proc.stdin.close()
        if proc.wait():
            raise SystemExit('Video export failed')
