# PartRelay two-minute live demo

## Setup

Use a factory profile and a supplier profile side by side. Start MySQL if it is stopped, then run the bundled demo.

```powershell
.\scripts\start-workspace-mysql.ps1
npm.cmd run build
npm.cmd run demo:live
```

With Playwright Chromium installed, run `npm.cmd run demo:profiles` in a second terminal to open separate factory and supplier profiles already signed in. The demo seeds the disposable `partrelay_test` schema. Run the browser and database tests before starting this demo server.

- For manual setup, open [the isolated demo](http://127.0.0.1:4317/) in two separate profiles. Choose **Factory desk** for fictional Deccan Forgeworks and **Factory stores** for fictional Vidarbha Toolworks.
- Open **Confirmations** in the supplier profile before the walkthrough.
- Keep the [captioned video](../output/shortlisting/partrelay-walkthrough.mp4), [storyboard](../output/shortlisting/storyboard.md) and [screenshots](../output/shortlisting/screenshots) open as presentation backups.

## Walkthrough

| Time | What to do | What to say |
| --- | --- | --- |
| 0:00–0:22 | From the factory, open **New emergency request**, select **Fill unlisted-part demo**, then create the request. | Deccan Forgeworks needs four pieces of Orange Axis Components `6310-2RS-C3`. Shared inventory shows zero results. |
| 0:22–0:43 | Select **Vidarbha Toolworks** under the local shelf-check form and send the check. Open **Review supplier offers**. | The factory invites an opted-in supplier in its cluster to look for the exact part. |
| 0:43–1:08 | In **Confirmations**, open Vidarbha's new **Local shelf check**. Choose **Reply with stock**, keep the count at **4**, enter the stock location, attest the identifier, and choose **Send private offer**. | Vidarbha finds four pieces that had no listing. The response makes a private piece record and a request-only offer. |
| 1:08–1:32 | In the factory, wait for the offer and choose **Reserve 4 pieces**. In the supplier profile, open **Reservations**, choose **Mark ready**, enter an optional fictional dispatch reference and choose **Mark collected or dispatched**. | The private offer arrives automatically. The hold protects the full quantity through handoff. |
| 1:32–2:00 | Choose **Confirm receipt**, enter an optional fictional delivery-note reference, then **Confirm all 4 pieces received**. Show the **Restart** step and choose **Record production restart** separately. Open **Impact**. | The timeline measures the digital workflow. The 24-hour baseline and ₹18,000 hourly rate are assumptions. A five-organization pilot would measure physical checks, receipt and restart. |

Replay the clean demo by restarting `demo:live` and reopening the two profiles before a new rehearsal. This reseeds the disposable schema. If live switching interrupts the demo, play the captioned video or use the screenshots for zero matches, the supplier shelf check, and the request-only offer.

Run `npm.cmd run demo:concurrency` separately to show that two requests for four of five available pieces yield one reservation and one stock conflict.

The 110-second captioned walkthrough includes the supporting spreadsheet validation, uncertain technical matching and failed-handoff recovery screenshots. Its timestamps represent automated state transitions with fictional participants.

For the recovery proof, open a dispatched reservation and report a handoff issue. In the supplier profile, record returned pieces and reconcile. In the factory profile, choose **Start follow-up** and set a new deadline. The new attempt links back to the original and can contact the local supplier again. The receipt history reports elapsed time from the original request and from the follow-up.
