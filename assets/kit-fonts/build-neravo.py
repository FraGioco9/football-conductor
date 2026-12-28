"""Build the original, squared Neravo number font from geometric outlines."""
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from pathlib import Path

segments = {
    'a': [(110,700),(470,700),(425,615),(155,615)],
    'b': [(480,680),(480,380),(395,365),(395,605)],
    'c': [(480,320),(480,20),(395,95),(395,335)],
    'd': [(110,0),(470,0),(425,85),(155,85)],
    'e': [(100,320),(185,335),(185,95),(100,20)],
    'f': [(100,680),(185,605),(185,365),(100,380)],
    'g': [(110,350),(160,392),(420,392),(470,350),(420,308),(160,308)],
}
patterns = ['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abfgcd']
order = ['.notdef','space'] + [f'num{i}' for i in range(10)]
glyphs = {}
for name in order:
    pen = TTGlyphPen(None)
    if name.startswith('num'):
        digit = int(name[3:])
        if digit == 0:
            outlines = [[(100,0),(480,0),(480,700),(100,700)], [(220,120),(220,580),(360,580),(360,120)]]
        elif digit == 1:
            outlines = [[(120,480),(120,600),(245,700),(390,700),(390,0),(250,0),(250,560)]]
        else:
            outlines = [segments[seg] for seg in patterns[digit]]
        for points in outlines:
            pen.moveTo(points[0])
            for point in points[1:]: pen.lineTo(point)
            pen.closePath()
    glyphs[name]=pen.glyph()
font=FontBuilder(1000,isTTF=True)
font.setupGlyphOrder(order)
font.setupCharacterMap({32:'space', **{48+i:f'num{i}' for i in range(10)}})
font.setupGlyf(glyphs)
font.setupHorizontalMetrics({name:(580,0) for name in order})
font.setupHorizontalHeader(ascent=800,descent=-200)
font.setupNameTable({'familyName':'Neravo Display','styleName':'Bold','uniqueFontIdentifier':'NeravoDisplay-Bold-1.0','fullName':'Neravo Display Bold','psName':'NeravoDisplay-Bold','version':'Version 1.0'})
font.setupOS2(sTypoAscender=800,sTypoDescender=-200,usWinAscent=800,usWinDescent=200,usWeightClass=700)
font.setupPost(); font.setupMaxp()
font.save(Path(__file__).with_name('NeravoDisplay-Bold.ttf'))
