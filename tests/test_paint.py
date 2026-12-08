import unittest
import server


class SharedPaintTest(unittest.TestCase):
    def test_server_validates_numeric_opacity_and_color(self):
        shape = dict(id='shape',kind='ellipse',x=0,y=0,w=100,h=100,z=1,color='#112233',fillColor='#aabbcc',fillOpacity=0)
        server.checked(dict(key='shape',value=shape))
        for patch in [dict(fillColor='red'),dict(fillOpacity=True),dict(fillOpacity=1.1),dict(strokeOpacity=-0.1)]:
            with self.subTest(patch=patch), self.assertRaises(server.Problem):
                server.checked(dict(key='shape',value={**shape,**patch}))
