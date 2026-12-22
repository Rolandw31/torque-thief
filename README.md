# Torque Thief

An original 3D endless chase game. Shim the ferret has made off with the good torque wrench, and Chief Mo wants it back. Runs in any modern browser, on phones and desktops. Plain JavaScript and three.js, with no build step.

**Controls:** swipe or arrow keys to change lanes, jump and roll. Double-tap or Space for full send.

## Leaderboard setup (Firebase, free plan)

1. In the [Firebase console](https://console.firebase.google.com), create a project. Google Analytics is not needed.
2. **Security > Authentication > Sign-in method:** enable **Anonymous**.
3. **Databases & Storage > Firestore:** create a database in **Production mode**.
4. On Firestore's **Rules** tab, replace everything with the contents of `firestore.rules` and publish.
5. In **Project settings > General > Your apps**, add a web app. Copy `apiKey` and `projectId` into `js/firebase-config.js`.

Those two values only identify the project, so they are fine in public code. `firestore.rules` decides who can read and write.

To remove a score, delete its row in Firestore under `boards/all/scores` and under this week's board, for example `boards/w2973.0/scores`.

## Run it locally

Serve the folder with any static web server, such as `python3 -m http.server`, then open the address it prints.
