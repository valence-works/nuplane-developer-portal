"""Packboat's bounded HTTP history monitor. It runs with Docker networking disabled."""
import datetime
import http.client
import socket
import sqlite3
import time

database = sqlite3.connect("/history/history.db")
database.execute("CREATE TABLE IF NOT EXISTS samples (id INTEGER PRIMARY KEY, observed TEXT NOT NULL, status INTEGER NOT NULL, binding TEXT)")


def sample():
    connection = http.client.HTTPConnection("localhost", timeout=5)
    try:
        connection.sock = socket.socket(socket.AF_UNIX)
        connection.sock.settimeout(5)
        connection.sock.connect("/binding/probe.sock")
        connection.request("GET", "/probe")
        response = connection.getresponse()
        return response.status, response.getheader("X-Packboat-Binding")
    except (OSError, http.client.HTTPException):
        return 503, None
    finally:
        connection.close()


while True:
    status, binding = sample()
    observed = datetime.datetime.now(datetime.timezone.utc).isoformat()
    with database:
        database.execute("INSERT INTO samples(observed,status,binding) VALUES (?,?,?)", (observed, status, binding))
        database.execute("DELETE FROM samples WHERE id <= (SELECT max(id) - 10080 FROM samples)")
    time.sleep(10)
