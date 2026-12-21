// Use the runner's ChromeDriver with a real rendering clock. Chrome's virtual
// time can advance timers between a viewport resize and its animation frame.
import {setTimeout as wait} from 'node:timers/promises';

async function driver(path, data, method = 'POST') {
  const response = await fetch('http://127.0.0.1:9515/session' + path, {
    method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
  });
  const {value} = await response.json();
  if (!response.ok) throw Error(value.message);
  return value;
}

const {sessionId} = await driver('', {capabilities: {alwaysMatch: {
  browserName: 'chrome',
  'goog:chromeOptions': {args: ['--headless', '--disable-gpu', '--window-size=2048,1440']}
}}});
const session = '/' + sessionId;
try {
  await driver(session + '/url', {url: process.argv[2]});
  const deadline = Date.now() + 60000;
  while (true) {
    const status = await driver(session + '/execute/sync', {
      script: "return document.getElementById('status').textContent", args: []
    });
    if (status === 'PASS') break;
    if (status.startsWith('FAIL') || Date.now() >= deadline) throw Error(status);
    await wait(250);
  }
  console.log('Chrome garden regression tests passed.');
} finally {
  await driver(session, undefined, 'DELETE');
}
