# A stand-in for the Spotify app on Linux, for the system tests: it answers MPRIS on the
# session bus under Spotify's name, org.mpris.MediaPlayer2.spotify, so the real playerctl
# can read and control it. The values are made up; this tests playerctl and the plugin's
# reading of it, not what the real Spotify app reports.
import dbus
import dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

DBusGMainLoop(set_as_default=True)
PLAYER = 'org.mpris.MediaPlayer2.Player'
TRACKS = [
    ('Night Drive', 'The Static Hours', 'Late', '/com/spotify/track/abc123', 271000000),
    ('Second Song', 'Mira Vale', 'Early', '/com/spotify/track/def456', 200000000),
]


class Spotify(dbus.service.Object):
    def __init__(self, bus):
        super().__init__(bus, '/org/mpris/MediaPlayer2')
        self.index = 0
        self.status = 'Playing'

    def metadata(self):
        title, artist, album, trackid, length = TRACKS[self.index]
        return dbus.Dictionary({
            'mpris:trackid': dbus.ObjectPath(trackid),
            'mpris:length': dbus.Int64(length),
            'xesam:title': title,
            'xesam:artist': dbus.Array([artist], signature='s'),
            'xesam:album': album,
        }, signature='sv')

    @dbus.service.method(dbus.PROPERTIES_IFACE, in_signature='ss', out_signature='v')
    def Get(self, interface, name):
        return self.GetAll(interface)[name]

    @dbus.service.method(dbus.PROPERTIES_IFACE, in_signature='s', out_signature='a{sv}')
    def GetAll(self, interface):
        if interface == PLAYER:
            return {
                'PlaybackStatus': self.status,
                'Metadata': self.metadata(),
                'Position': dbus.Int64(61500000),
                'CanControl': True, 'CanPlay': True, 'CanPause': True,
                'CanGoNext': True, 'CanGoPrevious': True,
            }
        return {'Identity': 'Spotify', 'DesktopEntry': 'spotify', 'CanQuit': False, 'CanRaise': False}

    @dbus.service.method(PLAYER)
    def PlayPause(self):
        self.status = 'Paused' if self.status == 'Playing' else 'Playing'

    @dbus.service.method(PLAYER)
    def Next(self):
        self.index = (self.index + 1) % len(TRACKS)

    @dbus.service.method(PLAYER)
    def Previous(self):
        self.index = (self.index - 1) % len(TRACKS)


bus = dbus.SessionBus()
name = dbus.service.BusName('org.mpris.MediaPlayer2.spotify', bus)
Spotify(bus)
print('MPRIS READY', flush=True)
GLib.MainLoop().run()
