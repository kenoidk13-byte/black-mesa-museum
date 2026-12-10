#!/usr/bin/env python3
"""Локальный сервер музея: то же, что `python3 -m http.server`, но без кэша.

Браузер любит держать в кэше старые .js, если сервер не сказал, что можно
не кэшировать. Здесь каждый ответ помечается `Cache-Control: no-store`,
поэтому после любой правки достаточно перезагрузить страницу — и видна
именно текущая версия, а не вчерашняя.

    python3 tools/serve.py 8123
"""
import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):  # тише в консоли
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), handler) as httpd:
        print('музей: http://127.0.0.1:%d/' % port, flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
