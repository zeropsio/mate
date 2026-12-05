# Settings Places

- Look in light at 390 × 844 first, then at 1786 × 1000. Use the existing Settings frame when the signed-in project has this build.
- `/design-settings-places.html?state=ladder` shows Drafts, main, a Git Stage and a Zerops Production in order. Production shows three addresses, each with a Copy button. The two web addresses come before the API address.
- `/design-settings-places.html?state=production` shows the same three addresses. Open DNS records for `shop.example` to see the A and AAAA records. The same disclosure starts open at `?state=production-dns`. The back button returns to Places in the project.
- `?state=reading`, `?state=release-failed`, `?state=outside`, `?state=withheld`, `?state=unfinished` and `?state=unavailable` cover an incoming read, a failed release with its Board link, a declared external deployment, withheld access, unfinished setup and a failed app read.
- `?state=production-recovering` shows Production Down and the release in progress in the same row.
- In the signed-in project open Settings beside Board. Open Production from Places, then open its Values sheet and check that its heading names Production.
