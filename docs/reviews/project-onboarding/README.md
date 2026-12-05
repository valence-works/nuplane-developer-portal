# First project draft and publication

The owner of an empty organization starts in **Projects → New project**. They choose an application template, an existing image, or a custom build. The template and existing-image entries lead to the current deployment review. A custom build starts with a named project and can save before any package source or publishing destination is available.

The create and configure forms reuse named organization resources. Owners can connect an existing endpoint through the same resource form used in Workbench. After saving, the project list provides a durable entry to the build plan. During plan review a custom image needs a configured base and exact package inputs. A destination can be chosen later.

For a build without a destination, **Review publication** shows the existing verified image and the exact configured registry and repository. When the destination is missing, an owner can configure it and return to the same build. A publisher without resource setup access can ask an owner. Cancellation returns to the build without sending a publication command. A changed project revision prompts another review.

The project record holds the draft. A reviewed plan records whether publication still needs a destination. Confirmation binds the named registry and repository to the publication of the existing verified image. Its accepted project revision is checked in the same commit as the publish operation. Reopening or retrying the accepted publication uses that recorded destination. Seeded projects retain their portal defaults. [Plan and publication endpoints](../../../src/Portal/BuildEndpoints.cs)

## Signed-in implementation evidence

| Screen | Capture |
| --- | --- |
| Starting choices in an empty organization | [Desktop](starting-point.jpg) |
| Stock Elsa Essentials review with zero registered resources | [Desktop](stock-review.jpg) |
| Named custom draft before choosing its base, feed or registry | [320px](custom-draft-mobile.jpg) |
| Publication review for the already-built image | [Desktop](publication-review.jpg) · [320px](publication-review-mobile.jpg) |

The disposable native ARM64 Docker and SQLite run reopened the custom draft after sign-out. It completed plan review and verified the image with no registry assigned. A publisher could read the missing destination and ask an owner to configure it. The owner connected the fixture registry, returned to the same build, cancelled once, rejected a stale revision and confirmed the refreshed destination. The recorded publication retained the original build and repository after another settings change. A second project reused the named feed and registry. [Run receipt](receipt.json) · [Open #104](https://github.com/valence-works/packboat/issues/104)

The fixture starts the stock review and leaves deployment unconfirmed. Provider-assisted creation and additional provider qualification remain in #104.
