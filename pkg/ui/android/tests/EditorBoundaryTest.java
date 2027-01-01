package org.bloodlang.ui;

import android.content.Context;
import android.graphics.Color;
import android.view.KeyEvent;
import android.view.View;
import java.io.*;
import java.lang.reflect.*;
import java.net.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.function.Consumer;
import javax.tools.*;

// Host-JVM boundary checks for BloodEditor deferred sync, session reset, and
// BloodView queued navigation keys across declined presents and detach/reattach.
//
// Compile alongside the view sources against an Android SDK jar (API 35+):
//   javac --release 8 -Xlint:all -Xlint:-options -Xlint:-deprecation -Werror \
//     -cp "$ANDROID_JAR" -d "$OUT" \
//     pkg/ui/android/java/org/bloodlang/ui/*.java pkg/ui/android/tests/*.java
// Run with a JDK (compiles minimal android.* runtime stubs into a temp dir):
//   java -cp "$OUT:$ANDROID_JAR" org.bloodlang.ui.EditorBoundaryTest
public final class EditorBoundaryTest {
    private static final int HEADER_BYTES = 96, ACTION_WORD_OFFSET = 76;
    private static final int ACTION_HOLD_IME = 0x40000000, ACTION_FORWARD_ARROWS = 0x08000000;
    private static final int ACTION_TOP_INSET = 0x04000000, ACTION_SMOOTH_IME_STEP = 0x00800000;
    private static final int ACTION_BG_RGB = 0x00100000, ACTION_DEFERRED = 0x00080000;
    private static int passed, failed;

    private EditorBoundaryTest() {}

    public static void main(String[] args) throws Exception {
        JavaCompiler javac = ToolProvider.getSystemJavaCompiler();
        if (javac == null) throw new IllegalStateException("JDK javac is required");
        Path tmp = Files.createTempDirectory("blood-editor-boundary-");
        int failures;
        try {
            Path src = tmp.resolve("src"), cls = tmp.resolve("cls");
            Files.createDirectories(cls);
            List<String> files = writeStubs(src);
            String cp = System.getProperty("java.class.path");
            List<String> cmd = new ArrayList<>(Arrays.asList(
                    "--release", "8", "-Xlint:-options", "-cp", cp, "-d", cls.toString()));
            cmd.addAll(files);
            int rc = javac.run(null, null, null, cmd.toArray(new String[0]));
            if (rc != 0) throw new IllegalStateException("stub javac failed: " + rc);
            List<URL> urls = new ArrayList<>();
            urls.add(cls.toUri().toURL());
            for (String entry : cp.split(File.pathSeparator)) {
                if (!entry.isEmpty()) urls.add(new File(entry).toURI().toURL());
            }
            try (URLClassLoader loader = new ChildFirstLoader(
                    urls.toArray(new URL[0]), EditorBoundaryTest.class.getClassLoader())) {
                Class<?> runner = loader.loadClass(EditorBoundaryTest.class.getName());
                failures = (Integer) runner.getDeclaredMethod("runAll").invoke(null);
            }
        } finally {
            deleteTree(tmp.toFile());
        }
        if (failures != 0) System.exit(1);
    }

    public static int runAll() throws Exception {
        passed = failed = 0;
        testSyncReturnValues();
        testDeferredNavKeysAndRetry();
        testTerminalDeferredFrame();
        testInFlightAndOverlappingTabs();
        testLifecycleClearsAndCap();
        testResetSessionSilent();
        testDetachReattachDeferredFirstFrame();
        System.out.println("EditorBoundaryTest: " + passed + " passed, " + failed + " failed");
        return failed;
    }

    private static void testSyncReturnValues() throws Exception {
        BloodView view = newAttachedView();
        BloodEditor editor = view.editor;
        check(!editor.sync(null, 1f, null, null), "null sync while idle returns false");
        check(!editor.sync(new byte[0], 1f, null, null), "empty record returns false");
        check(!editor.sync(new byte[95], 1f, null, null), "short 95-byte record returns false");
        check(editor.sync(deferredRecord(), 1f, null, null), "valid deferred while idle is true");
        check(editor.fieldId() == 0 && editor.getVisibility() == View.GONE,
                "deferred while idle keeps editor hidden and empty");

        // Install field 1 (with one span to exercise echo-branch returns).
        byte[] a = record(1L, 1L, 0, 0, "Name", "alpha", 0, 0f, 0, 1);
        check(!editor.sync(a, 1f, null, null), "initial sync returns false");
        check(editor.fieldId() == 1L && "alpha".equals(editor.getText().toString()),
                "initial sync installs field 1");
        check(!editor.sync(a, 1f, null, null), "identical span echo returns false");
        byte[] aNoSpan = rec(1L, 1L, "Name", "alpha");
        check(!editor.sync(aNoSpan, 1f, null, null), "span-clearing echo returns false");
        check(!editor.sync(aNoSpan, 1f, null, null), "no-span echo returns false");
        byte[] aDiffText = record(1L, 1L, 0, 0, "Name", "other", 0, 0f, 0, 1);
        check(!editor.sync(aDiffText, 1f, null, null), "stale-text span echo returns false");

        // Valid deferred record retains field 1 and returns true.
        setField(editor, "hideImeWhileHeld", true);
        check(editor.sync(deferredRecord(), 2f, null, null), "valid deferred returns true");
        check(editor.fieldId() == 1L && "alpha".equals(editor.getText().toString()),
                "valid deferred retains field 1 text");
        check(boolField(editor, "hideImeWhileHeld"),
                "valid deferred leaves hideImeWhileHeld intact");
        check(((Float) getField(editor, "density")).floatValue() == 1f,
                "valid deferred leaves density intact");

        // Malformed deferred records must return false and clear hideImeWhileHeld.
        byte[] extraByte = Arrays.copyOf(deferredRecord(), 97);
        check(!editor.sync(extraByte, 1f, null, null), "97-byte deferred returns false");
        check(!boolField(editor, "hideImeWhileHeld"), "97-byte deferred clears hideImeWhileHeld");
        byte[] extraFlag = deferredRecord();
        ByteBuffer.wrap(extraFlag).order(ByteOrder.LITTLE_ENDIAN)
                .putInt(ACTION_WORD_OFFSET, ACTION_DEFERRED | 1);
        check(!editor.sync(extraFlag, 1f, null, null), "deferred with extra bit returns false");
        byte[] nonzeroId = deferredRecord();
        nonzeroId[0] = 1;
        check(!editor.sync(nonzeroId, 1f, null, null), "deferred with nonzero id returns false");
        byte[] nonzeroTail = deferredRecord();
        nonzeroTail[95] = 1;
        check(!editor.sync(nonzeroTail, 1f, null, null), "deferred with byte 95 returns false");

        // Short tail and invalid hint/span lengths return false.
        byte[] shortTail = new byte[HEADER_BYTES];
        ByteBuffer.wrap(shortTail).order(ByteOrder.LITTLE_ENDIAN)
                .putInt(ACTION_WORD_OFFSET, ACTION_BG_RGB);
        check(!editor.sync(shortTail, 1f, null, null), "short tail record returns false");
        byte[] badHint = rec(1L, 2L, "", "x");
        ByteBuffer.wrap(badHint).order(ByteOrder.LITTLE_ENDIAN).putInt(84, 99);
        check(!editor.sync(badHint, 1f, null, null), "bad hint length returns false");
        byte[] badSpan = rec(1L, 2L, "", "x");
        ByteBuffer.wrap(badSpan).order(ByteOrder.LITTLE_ENDIAN).putInt(92, 5);
        check(!editor.sync(badSpan, 1f, null, null), "bad span count returns false");

        // Echo branch with null live Editable returns false.
        Object savedBuf = getField(editor, "buf");
        setField(editor, "buf", null);
        check(!editor.sync(a, 1f, null, null), "null live Editable echo returns false");
        setField(editor, "buf", savedBuf);
        check(!editor.sync(null, 1f, null, null), "null sync clearing field returns false");
        check(editor.fieldId() == 0 && editor.getVisibility() == View.GONE,
                "null sync hides editor");
    }

    private static void testDeferredNavKeysAndRetry() throws Exception {
        BloodView view = newAttachedView();
        List<String> delivered = deliveredLog(view);
        sync(view, rec(1L, 1L, "A", "one"), 0L);

        // Press Tab then 'A' while frame 1 is declined.
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq1 = view.currentFocusNavSeq();
        check(seq1 != 0L, "Tab starts focus navigation");
        keyDown(view, KeyEvent.KEYCODE_A);
        check(pendingCount(view) == 1 && delivered.isEmpty(), "key queued while changing focus");

        // Deferred frame must keep changingFocus and queued key out of field 1.
        sync(view, deferredRecord(), seq1);
        check(view.currentFocusNavSeq() == seq1, "deferred sync keeps focus nav active");
        check(pendingCount(view) == 1 && delivered.isEmpty(), "deferred sync holds queued key");
        check(view.editor.fieldId() == 1L, "deferred sync keeps field 1 active");

        // Another key typed before retry queues behind 'A'.
        keyDown(view, KeyEvent.KEYCODE_B);
        check(pendingCount(view) == 2 && delivered.isEmpty(), "second key queues while deferred");

        // Retry frame captures the still-active seq and settles on field 2.
        long retrySeq = view.currentFocusNavSeq();
        check(retrySeq == seq1, "retry frame observes same focus nav seq");
        sync(view, rec(2L, 1L, "B", "two"), retrySeq);
        check(view.currentFocusNavSeq() == 0L, "settled retry ends focus nav");
        check(pendingCount(view) == 0, "settled retry drains pendingKeys");
        check(delivered.equals(Arrays.asList("2:" + KeyEvent.KEYCODE_A, "2:" + KeyEvent.KEYCODE_B)),
                "queued keys delivered to field 2 in order: " + delivered);

        // Deferred then cancelled/unmounted (null sync) also resumes queued keys.
        delivered.clear();
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq2 = view.currentFocusNavSeq();
        keyDown(view, KeyEvent.KEYCODE_C);
        sync(view, deferredRecord(), seq2);
        check(pendingCount(view) == 1, "deferred before unmount holds key");
        sync(view, null, view.currentFocusNavSeq());
        check(view.currentFocusNavSeq() == 0L && pendingCount(view) == 0,
                "null sync after deferred resumes queue");
        check(delivered.equals(Arrays.asList("0:" + KeyEvent.KEYCODE_C)),
                "key after unmount delivered with no active field: " + delivered);

        // Malformed deferred record is rejected (false) and does not stay deferred.
        delivered.clear();
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq3 = view.currentFocusNavSeq();
        keyDown(view, KeyEvent.KEYCODE_A);
        byte[] bad = deferredRecord();
        bad[4] = 1;
        sync(view, bad, seq3);
        check(view.currentFocusNavSeq() == 0L && pendingCount(view) == 0,
                "malformed deferred record does not hold queue");
    }

    private static void beginFrame(BloodView view, long frameId) throws Exception {
        setField(view, "pending", false);
        setField(view, "inFlight", true);
        setField(view, "inFlightId", frameId);
    }

    private static void testTerminalDeferredFrame() throws Exception {
        final int frameFlag = 1, editorFlag = 2;
        BloodView view = newAttachedView();
        setField(view, "visible", true);
        setField(view, "ready", true);
        List<String> delivered = deliveredLog(view);
        sync(view, rec(1L, 1L, "A", "one"), 0L);

        // Transient drop (FRAME set via host retry) keeps keys suspended until retry settles.
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq1 = view.currentFocusNavSeq();
        keyDown(view, KeyEvent.KEYCODE_A);
        beginFrame(view, 1L);
        boolean def1 = sync(view, deferredRecord(), seq1);
        view.finishFrame(true, 1L, frameFlag | editorFlag, false, -1L, 0L, def1, seq1);
        check(def1 && view.currentFocusNavSeq() == seq1 && pendingCount(view) == 1
                && delivered.isEmpty(), "transient deferred drop keeps keys suspended");
        check(boolField(view, "pending"), "transient deferred drop schedules retry frame");
        beginFrame(view, 2L);
        boolean def2 = sync(view, rec(2L, 1L, "B", "two"), seq1);
        view.finishFrame(true, 2L, editorFlag, false, -1L, 0L, def2, seq1);
        check(!def2 && view.currentFocusNavSeq() == 0L && pendingCount(view) == 0
                && delivered.equals(Arrays.asList("2:" + KeyEvent.KEYCODE_A)),
                "transient drop retry delivers queued key to field 2: " + delivered);

        // Guards: newer in-flight frame, stale surface, stale seq, and future wake keep the hold.
        delivered.clear();
        sync(view, rec(1L, 2L, "A", "one"), 0L);
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq2 = view.currentFocusNavSeq();
        keyDown(view, KeyEvent.KEYCODE_A);
        beginFrame(view, 4L);
        boolean def3 = sync(view, deferredRecord(), seq2);
        view.finishFrame(true, 3L, editorFlag, false, -1L, 0L, def3, seq2);
        check(view.currentFocusNavSeq() == seq2 && pendingCount(view) == 1,
                "older overlapping frame does not cancel deferred hold");
        view.finishFrame(false, 4L, editorFlag, false, -1L, 0L, def3, seq2);
        check(view.currentFocusNavSeq() == seq2 && pendingCount(view) == 1,
                "non-current surface does not cancel deferred hold");
        beginFrame(view, 5L);
        view.finishFrame(true, 5L, editorFlag, false, -1L, 0L, def3, 0L);
        check(view.currentFocusNavSeq() == seq2 && pendingCount(view) == 1,
                "stale frameFocusSeq does not cancel deferred hold");
        beginFrame(view, 6L);
        view.finishFrame(true, 6L, editorFlag, false, 50_000_000L, System.nanoTime(), def3, seq2);
        check(view.currentFocusNavSeq() == seq2 && pendingCount(view) == 1,
                "deferred frame with future wake keeps hold");

        // Terminal unretried drop (no FRAME, WAKE_NONE = -1, even with missed vsync) cancels hold
        // without replaying queued post-Tab key into field 1 or scheduling a retry frame.
        beginFrame(view, 7L);
        setField(view, "pendingVsyncNs", 12345L);
        boolean def4 = sync(view, deferredRecord(), seq2);
        view.finishFrame(true, 7L, editorFlag, false, -1L, 0L, def4, seq2);
        check(def4 && view.currentFocusNavSeq() == 0L && !boolField(view, "changingFocus"),
                "terminal deferred drop clears changingFocus");
        check(pendingCount(view) == 0 && delivered.isEmpty(),
                "terminal deferred drop discards queued key without delivering to field 1");
        check(!boolField(view, "pending") && !boolField(view, "scheduled"),
                "terminal deferred drop does not schedule a retry frame");
        keyDown(view, KeyEvent.KEYCODE_B);
        check(pendingCount(view) == 0 && delivered.equals(Arrays.asList("1:" + KeyEvent.KEYCODE_B)),
                "subsequent key after terminal drop is not swallowed: " + delivered);

        // WAKE_UNREPORTED (-2) also ends the hold; test ends with no settled sync or detach.
        delivered.clear();
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq3 = view.currentFocusNavSeq();
        keyDown(view, KeyEvent.KEYCODE_A);
        beginFrame(view, 8L);
        boolean def5 = sync(view, deferredRecord(), seq3);
        view.finishFrame(true, 8L, editorFlag, false, -2L, 0L, def5, seq3);
        check(view.currentFocusNavSeq() == 0L && pendingCount(view) == 0 && delivered.isEmpty(),
                "unreported-wake terminal deferred drop cancels hold without replay");
        keyDown(view, KeyEvent.KEYCODE_C);
        check(pendingCount(view) == 0 && delivered.equals(Arrays.asList("1:" + KeyEvent.KEYCODE_C)),
                "subsequent key after unreported-wake drop is delivered: " + delivered);
    }

    private static void testInFlightAndOverlappingTabs() throws Exception {
        BloodView view = newAttachedView();
        List<String> delivered = deliveredLog(view);
        sync(view, rec(1L, 1L, "A", "one"), 0L);

        // Frame 1 starts before Tab is pressed (seq 0).
        long preTabSeq = view.currentFocusNavSeq();
        check(preTabSeq == 0L, "pre-Tab frame has seq 0");
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long tab1Seq = view.currentFocusNavSeq();
        keyDown(view, KeyEvent.KEYCODE_A);

        // Earlier non-Tab frame finishing must not drain keys for the new Tab.
        sync(view, rec(1L, 1L, "A", "one"), preTabSeq);
        check(view.currentFocusNavSeq() == tab1Seq && pendingCount(view) == 1
                && delivered.isEmpty(), "earlier non-Tab frame does not drain new Tab keys");

        // Queue a second Tab and 'B' behind 'A', with two overlapping frames for Tab 1.
        keyDown(view, KeyEvent.KEYCODE_TAB);
        keyDown(view, KeyEvent.KEYCODE_B);
        long overlapSeq = view.currentFocusNavSeq();
        check(overlapSeq == tab1Seq, "overlapping frame captures Tab 1 seq");

        // First Tab-1 frame settles on field 2: drains 'A', starts Tab 2, holds 'B'.
        sync(view, rec(2L, 1L, "B", "two"), tab1Seq);
        long tab2Seq = view.currentFocusNavSeq();
        check(tab2Seq != 0L && tab2Seq != tab1Seq, "queued second Tab advances seq");
        check(delivered.equals(Arrays.asList("2:" + KeyEvent.KEYCODE_A)),
                "first key delivered to field 2: " + delivered);
        check(pendingCount(view) == 1, "key after second Tab remains queued");

        // Overlapping Tab-1 frame must not drain 'B' into field 2.
        sync(view, rec(2L, 1L, "B", "two"), overlapSeq);
        check(view.currentFocusNavSeq() == tab2Seq && pendingCount(view) == 1,
                "stale overlapping frame does not drain Tab 2 keys");

        // Tab-2 frame settles on field 3 and drains 'B'.
        sync(view, rec(3L, 1L, "C", "three"), tab2Seq);
        check(view.currentFocusNavSeq() == 0L && pendingCount(view) == 0,
                "Tab 2 frame finishes draining");
        check(delivered.equals(Arrays.asList("2:" + KeyEvent.KEYCODE_A, "3:" + KeyEvent.KEYCODE_B)),
                "second key delivered to field 3: " + delivered);

        // Direct tab() (e.g. IME Next) while changingFocus is active advances seq.
        delivered.clear();
        view.tab(false);
        long next1 = view.currentFocusNavSeq();
        view.tab(false);
        long next2 = view.currentFocusNavSeq();
        check(next2 != next1 && next2 != 0L, "second direct tab advances seq");
        keyDown(view, KeyEvent.KEYCODE_C);
        sync(view, rec(4L, 1L, "D", "four"), next1);
        check(pendingCount(view) == 1 && delivered.isEmpty(),
                "frame for first direct tab does not drain second");
        sync(view, rec(5L, 1L, "E", "five"), next2);
        check(delivered.equals(Arrays.asList("5:" + KeyEvent.KEYCODE_C)),
                "frame for second direct tab drains into field 5: " + delivered);
    }

    private static void testLifecycleClearsAndCap() throws Exception {
        BloodView view = newAttachedView();
        List<String> delivered = deliveredLog(view);
        sync(view, rec(1L, 1L, "A", "one"), 0L);
        keyDown(view, KeyEvent.KEYCODE_TAB);
        long seq = view.currentFocusNavSeq();
        sync(view, deferredRecord(), seq);

        // Pending queue is bounded when a present never retries; BACK still bypasses.
        for (int i = 0; i < BloodView.MAX_PENDING_KEYS + 20; i++) keyDown(view, KeyEvent.KEYCODE_A);
        check(pendingCount(view) == BloodView.MAX_PENDING_KEYS, "pendingKeys is capped");
        keyDown(view, KeyEvent.KEYCODE_BACK);
        check(delivered.equals(Arrays.asList("1:" + KeyEvent.KEYCODE_BACK)),
                "BACK bypasses deferred focus queue");

        // Window focus loss clears queued keys while keeping focus hold until settled.
        view.onWindowFocusChanged(false);
        check(pendingCount(view) == 0 && view.currentFocusNavSeq() == seq,
                "window focus loss clears pendingKeys and keeps hold");

        // Hiding view clears queued keys while keeping focus hold until settled.
        keyDown(view, KeyEvent.KEYCODE_A);
        view.onVisibilityAggregated(false);
        check(pendingCount(view) == 0 && view.currentFocusNavSeq() == seq,
                "visibility loss clears pendingKeys and keeps hold");

        // Surface destruction clears queued keys while keeping focus hold and editor.
        keyDown(view, KeyEvent.KEYCODE_A);
        view.surfaceCreated(null);
        view.surfaceDestroyed(null);
        check(pendingCount(view) == 0 && view.currentFocusNavSeq() == seq,
                "surfaceDestroyed clears pendingKeys and keeps hold");
        check(view.editor.fieldId() == 1L, "surfaceDestroyed keeps same native session editor");

        // Settling after surface returns clears the hold.
        sync(view, rec(2L, 1L, "B", "two"), seq);
        check(view.currentFocusNavSeq() == 0L, "settled frame clears hold after surface loss");

        // Detach clears both pendingKeys and changingFocus; detached Tab does not arm hold.
        keyDown(view, KeyEvent.KEYCODE_TAB);
        keyDown(view, KeyEvent.KEYCODE_A);
        view.onDetachedFromWindow();
        check(pendingCount(view) == 0 && view.currentFocusNavSeq() == 0L,
                "detach clears pendingKeys and changingFocus");
        view.tab(false);
        check(view.currentFocusNavSeq() == 0L, "detached tab does not arm changingFocus");
    }

    private static void testResetSessionSilent() throws Exception {
        BloodView view = newAttachedView();
        BloodEditor editor = view.editor;
        int flags = ACTION_FORWARD_ARROWS | ACTION_SMOOTH_IME_STEP
                | ACTION_TOP_INSET | ACTION_BG_RGB;
        editor.sync(record(7L, 11L, 1, flags, "Prompt", "hello", 0xffff0000, 8f, 0x112233, 1),
                2f, null, null);
        setField(editor, "drawnField", 7L);
        setField(editor, "pendingDrawnField", 7L);
        setField(editor, "hideImeWhileHeld", true);
        setField(editor, "imeSuspendWanted", true);
        setField(editor, "imeSuspended", true);
        setField(editor, "lastEdit", 1000L);
        Object mode = Class.forName("android.view.ActionMode", true,
                EditorBoundaryTest.class.getClassLoader()).getDeclaredConstructor().newInstance();
        setField(editor, "activeActionMode", mode);
        // Queue a delayed submit from this session.
        editor.onKeyDown(KeyEvent.KEYCODE_ENTER,
                new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER));
        check(((ArrayDeque<?>) getField(editor, "pending")).size() == 1,
                "submit queued behind recent edit");
        Runnable oldFlush = (Runnable) getField(editor, "flushPending");
        check(oldFlush != null, "flushPending scheduled for queued submit");

        // Capture posted callbacks and counters while worker is still non-null.
        List<?> workerPosts = listField(getField(view, "worker"), "posted");
        workerPosts.clear();
        Object ime = getField(editor, "ime");
        int hidesBefore = intField(ime, "hideCalls");
        int ownerFocusBefore = intField(view, "requestFocusCount");
        int genBefore = intField(editor, "pendingDrawnGen");
        editor.resetSession();
        check(workerPosts.isEmpty(), "resetSession emits zero worker events");
        check(intField(ime, "hideCalls") == hidesBefore,
                "resetSession does not call hideSoftInputFromWindow");
        check(intField(view, "requestFocusCount") == ownerFocusBefore,
                "resetSession does not call owner.requestFocus");
        check(editor.fieldId() == 0L, "resetSession clears field");
        check(longField(editor, "revision") == 0L, "resetSession clears revision");
        check(longField(editor, "drawnField") == 0L, "resetSession clears drawnField");
        check(longField(editor, "pendingDrawnField") == 0L,
                "resetSession clears pendingDrawnField");
        check(intField(editor, "pendingDrawnGen") > genBefore,
                "resetSession advances pendingDrawnGen");
        check(editor.getVisibility() == View.GONE && !editor.hasFocus(),
                "resetSession hides and unfocuses editor");
        check("".equals(editor.getText().toString()) && editor.getHint() == null,
                "resetSession clears text and hint");
        check(editor.getSelectionStart() == 0 && editor.getSelectionEnd() == 0,
                "resetSession resets selection");
        check(!editor.forwardsArrows() && !editor.smoothsImeStep() && !editor.password(),
                "resetSession clears editor mode flags");
        check(!boolField(editor, "hideImeWhileHeld") && !boolField(editor, "imeSuspendWanted")
                && !boolField(editor, "imeSuspended") && !boolField(editor, "updating"),
                "resetSession clears IME flags and restores updating");
        check(intField(editor, "topInsetPx") == 0 && intField(editor, "paddingTop") == 0
                && intField(editor, "bgColor") == 0,
                "resetSession clears inset padding and bgColor");
        check(listField(editor, "ownedSpans").isEmpty() && getField(editor, "lastSpanText") == null
                && ((ArrayDeque<?>) getField(editor, "pending")).isEmpty(),
                "resetSession clears spans and pending callbacks");

        // Stale finishDrawn from the old session must be ignored.
        Method finishDrawn = BloodEditor.class.getDeclaredMethod(
                "finishDrawn", long.class, int.class);
        finishDrawn.setAccessible(true);
        finishDrawn.invoke(editor, Long.valueOf(7L), Integer.valueOf(genBefore));
        check(workerPosts.isEmpty() && longField(editor, "drawnField") == 0L,
                "stale finishDrawn is ignored after resetSession");
        check(boolField(mode, "finished") && getField(editor, "activeActionMode") == null,
                "resetSession finishes activeActionMode");
        check(getField(editor, "flushPending") == null, "resetSession clears flushPending");

        // A stale flushPending firing after a new session queues work must be a no-op.
        editor.sync(rec(8L, 1L, "N", "new"), 1f, null, null);
        setField(editor, "lastEdit", 1000L);
        final boolean[] ran = {false};
        editor.afterTyping(() -> ran[0] = true);
        oldFlush.run();
        check(!ran[0] && ((ArrayDeque<?>) getField(editor, "pending")).size() == 1,
                "stale flushPending does not flush replacement session queue");
    }

    private static void testDetachReattachDeferredFirstFrame() throws Exception {
        BloodView view = newAttachedView();
        BloodEditor editor = view.editor;
        Object oldWorker = getField(view, "worker");
        Object oldThread = getField(view, "thread");

        // Session 1 shows password field A (id=1, rev=5) with tinted caret.
        editor.sync(record(1L, 5L, 2, 0, "OldHint", "alpha", 0xffff0000, 0f, 0, 0), 1f, null, null);
        check(editor.password() && editor.getVisibility() == View.VISIBLE,
                "session 1 installs field A");
        check(Integer.valueOf(0xffff0000).equals(getField(editor.getTextCursorDrawable(), "tint")),
                "session 1 applies cursor tint");
        List<Runnable> oldEditorPosts = copyRunnables(listField(editor, "posted"));
        check(!oldEditorPosts.isEmpty(), "session 1 queued showSoftInput");
        listField(editor, "posted").clear();
        Object ime = getField(editor, "ime");
        int showsBefore = intField(ime, "showCalls");

        // Quick detach + reattach reuses the worker thread and creates a new Handler.
        editor.onDetachedFromWindow();
        view.onDetachedFromWindow();
        check(getField(view, "worker") == null, "detach clears worker");
        view.onAttachedToWindow();
        editor.onAttachedToWindow();
        Object newWorker = getField(view, "worker");
        check(newWorker != null && newWorker != oldWorker && getField(view, "thread") == oldThread,
                "quick reattach queues new Handler on same thread");

        // Session 2's first present is declined (None -> B deferred record).
        check(editor.sync(deferredRecord(), 1f, null, null),
                "session 2 deferred first present returns true");
        check(editor.fieldId() == 0L && editor.getVisibility() == View.GONE
                && !editor.hasFocus() && !editor.password()
                && "".equals(editor.getText().toString()) && editor.getHint() == null,
                "session 2 deferred first present stays empty and hidden");

        // Even if session 2 opens the exact same (id=1, rev=5, kind=2, action=0) held,
        // it must not be treated as an echo and session 1's showSoftInput is dropped.
        check(!editor.sync(record(1L, 5L, 2, ACTION_HOLD_IME, "NewHint", "beta", 0, 0f, 0, 0),
                1f, null, null), "session 2 same-id sync returns false");
        for (Runnable r : oldEditorPosts) r.run();
        check(intField(ime, "showCalls") == showsBefore,
                "stale showSoftInput from session 1 is ignored");
        check("beta".equals(editor.getText().toString())
                && "NewHint".equals(editor.getHint().toString()) && editor.password(),
                "session 2 replaces identical (id, rev, kind, action) instead of echoing");
        Object cursor = editor.getTextCursorDrawable();
        check(getField(cursor, "tint") == null,
                "session 2 caretColor 0 clears session 1 drawable tint");

        // Subsequent settled sync(B) shows B cleanly and posts showSoftInput.
        listField(editor, "posted").clear();
        check(!editor.sync(rec(2L, 1L, "Email", "gamma"),
                1f, null, null), "settled sync(B) returns false");
        check(editor.fieldId() == 2L && editor.getVisibility() == View.VISIBLE
                && editor.hasFocus() && "gamma".equals(editor.getText().toString())
                && "Email".equals(editor.getHint().toString()),
                "settled sync(B) shows field B cleanly");
        for (Runnable r : copyRunnables(listField(editor, "posted"))) r.run();
        check(intField(ime, "showCalls") == showsBefore + 1,
                "session 2 showSoftInput fires for field B");
    }

    private static BloodView newAttachedView() throws Exception {
        Context ctx = (Context) Class.forName("android.content.Context", true,
                EditorBoundaryTest.class.getClassLoader()).getDeclaredConstructor().newInstance();
        BloodView view = new BloodView(ctx);
        setField(view, "density", 1f);
        view.onAttachedToWindow();
        view.editor.onAttachedToWindow();
        return view;
    }

    private static List<String> deliveredLog(BloodView view) throws Exception {
        List<String> out = new ArrayList<>();
        Consumer<KeyEvent> cb = e -> out.add(view.editor.fieldId() + ":" + e.getKeyCode());
        Class.forName("android.view.ViewGroup", true, EditorBoundaryTest.class.getClassLoader())
                .getField("keyHook").set(null, cb);
        return out;
    }

    private static void keyDown(BloodView v, int c) {
        v.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, c));
    }
    private static boolean sync(BloodView v, byte[] s, long seq) {
        return v.applyEditorSync(s, null, null, false, seq);
    }
    private static byte[] rec(long id, long rev, String h, String v) {
        return record(id, rev, 0, 0, h, v, 0, 0f, 0, 0);
    }
    private static int pendingCount(BloodView v) throws Exception {
        return ((ArrayDeque<?>) getField(v, "pendingKeys")).size();
    }

    private static byte[] deferredRecord() {
        byte[] out = new byte[HEADER_BYTES];
        ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN)
                .putInt(ACTION_WORD_OFFSET, ACTION_DEFERRED);
        return out;
    }

    private static byte[] record(long id, long rev, int keyboard, int actionWord,
            String hint, String value, int caretColor, float topInset, int bgRgb, int spans) {
        byte[] h = hint.getBytes(StandardCharsets.UTF_8);
        byte[] v = value.getBytes(StandardCharsets.UTF_8);
        boolean inset = (actionWord & ACTION_TOP_INSET) != 0;
        boolean bg = (actionWord & ACTION_BG_RGB) != 0;
        int tail = (inset ? 4 : 0) + (bg ? 4 : 0);
        ByteBuffer b = ByteBuffer.allocate(HEADER_BYTES + h.length + v.length + spans * 16 + tail)
                .order(ByteOrder.LITTLE_ENDIAN);
        b.putLong(id).putLong(rev).putInt(v.length).putInt(v.length);
        for (int i = 0; i < 2; i++) b.putFloat(10).putFloat(20).putFloat(200).putFloat(40);
        b.putFloat(16).putFloat(20).putInt(Color.BLACK).putInt(0);
        b.putInt(keyboard).putInt(actionWord);
        b.putInt(Color.GRAY).putInt(h.length).putInt(caretColor).putInt(spans);
        b.put(h).put(v);
        int end = Math.min(1, v.length);
        for (int i = 0; i < spans; i++) b.putInt(0).putInt(end).putInt(0xff).putInt(0);
        if (inset) b.putFloat(topInset);
        if (bg) b.putInt(bgRgb);
        return b.array();
    }

    private static Object getField(Object t, String n) throws Exception {
        return findField(t.getClass(), n).get(t);
    }
    private static void setField(Object t, String n, Object v) throws Exception {
        findField(t.getClass(), n).set(t, v);
    }
    static int intField(Object t, String n) throws Exception { return (Integer) getField(t, n); }
    static long longField(Object t, String n) throws Exception { return (Long) getField(t, n); }
    private static boolean boolField(Object t, String n) throws Exception {
        return Boolean.TRUE.equals(getField(t, n));
    }
    private static List<?> listField(Object t, String n) throws Exception {
        return (List<?>) getField(t, n);
    }

    private static List<Runnable> copyRunnables(List<?> items) {
        List<Runnable> out = new ArrayList<>(items.size());
        for (Object item : items) out.add((Runnable) item);
        return out;
    }

    private static Field findField(Class<?> type, String name) throws NoSuchFieldException {
        for (Class<?> c = type; c != null; c = c.getSuperclass()) {
            try {
                Field f = c.getDeclaredField(name);
                f.setAccessible(true);
                return f;
            } catch (NoSuchFieldException ignored) {}
        }
        throw new NoSuchFieldException(type.getName() + "." + name);
    }

    private static void check(boolean ok, String label) {
        if (ok) passed++;
        else { failed++; System.err.println("FAIL: " + label); }
    }

    private static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        if (!f.delete() && f.exists()) f.deleteOnExit();
    }

    private static final class ChildFirstLoader extends URLClassLoader {
        ChildFirstLoader(URL[] urls, ClassLoader parent) { super(urls, parent); }
        @Override protected Class<?> loadClass(String name, boolean resolve)
                throws ClassNotFoundException {
            synchronized (getClassLoadingLock(name)) {
                Class<?> c = findLoadedClass(name);
                if (c == null && (name.startsWith("android.")
                        || name.startsWith("org.bloodlang.ui."))) {
                    try { c = findClass(name); } catch (ClassNotFoundException ignored) {}
                }
                if (c == null) c = super.loadClass(name, false);
                if (resolve) resolveClass(c);
                return c;
            }
        }
    }

    private static final String STUB_IMPORTS = "import android.content.Context;"
            + "import android.content.res.*;import android.graphics.*;"
            + "import android.graphics.drawable.Drawable;import android.os.*;import android.text.*;"
            + "import android.util.*;import android.view.*;import java.util.*;";
    private static final String[][] STUBS = {
        {"animation.ValueAnimator","public class ValueAnimator{"
         +"public static boolean areAnimatorsEnabled(){return true;}}"},
        {"os.Build","public class Build{public static class VERSION{public static final int "
         +"SDK_INT=29;}}"},
        {"os.Looper","public class Looper{static final Looper MAIN=new Looper(Thread.currentThread("
         +"));final Thread t;public Looper(Thread t){this.t=t;}public static Looper getMainLooper()"
         +"{return MAIN;}public boolean isCurrentThread(){return Thread.currentThread()==t;}public "
         +"Thread getThread(){return t;}}"},
        {"os.Handler","public class Handler{final Looper l;public final List<Runnable> posted=new "
         +"ArrayList<>();public Handler(Looper l){this.l=l;}public static Handler createAsync(Loope"
         +"r l){return new Handler(l);}public Looper getLooper(){return l;}public boolean "
         +"post(Runnable r){posted.add(r);return true;}public boolean postDelayed(Runnable r,long "
         +"ms){posted.add(r);return true;}public boolean postAtTime(Runnable r,long ms){posted.add("
         +"r);return true;}public void removeCallbacks(Runnable r){posted.remove(r);}}"},
        {"os.HandlerThread","public class HandlerThread extends Thread{final Looper l=new "
         +"Looper(this);public HandlerThread(String name){super(name);}@Override public void "
         +"start(){}public Looper getLooper(){return l;}public boolean quitSafely(){return true;}"
         +"}"},
        {"os.Process","public class Process{public static final int THREAD_PRIORITY_DEFAULT=0;"
         +"public static final int THREAD_PRIORITY_URGENT_DISPLAY=-8;public static int "
         +"myTid(){return 1;}public static void setThreadPriority(int p){}}"},
        {"os.SystemClock","public class SystemClock{public static long nowMs=1000L;public static "
         +"long uptimeMillis(){return nowMs;}}"},
        {"util.DisplayMetrics","public class DisplayMetrics{public float density=1f;}"},
        {"util.TypedValue","public class TypedValue{public static final int COMPLEX_UNIT_PX=0,COMPL"
         +"EX_UNIT_SP=2;public static float applyDimension(int u,float v,DisplayMetrics m){return "
         +"v*m.density;}}"},
        {"content.res.Configuration","public class Configuration{public float fontScale=1f;}"},
        {"content.res.Resources","public class Resources{final DisplayMetrics dm=new DisplayMetrics"
         +"();final Configuration cfg=new Configuration();public DisplayMetrics getDisplayMetrics()"
         +"{return dm;}public Configuration getConfiguration(){return cfg;}}"},
        {"content.Context","import android.hardware.display.DisplayManager;import android.view.acce"
         +"ssibility.AccessibilityManager;import android.view.inputmethod.InputMethodManager;"
         +"public class Context{final Resources res=new Resources();final InputMethodManager "
         +"imm=new InputMethodManager();final AccessibilityManager am=new AccessibilityManager();"
         +"final DisplayManager dm=new DisplayManager();public Context getApplicationContext(){retu"
         +"rn this;}public Resources getResources(){return res;}public <T> T getSystemService(Class"
         +"<T> c){if(c==InputMethodManager.class)return c.cast(imm);if(c==AccessibilityManager.clas"
         +"s)return c.cast(am);if(c==DisplayManager.class)return c.cast(dm);return null;}}"},
        {"graphics.Rect","public class Rect{public int left,top,right,bottom;public Rect(){}public "
         +"Rect(int l,int t,int r,int b){left=l;top=t;right=r;bottom=b;}public boolean "
         +"isEmpty(){return left>=right||top>=bottom;}}"},
        {"graphics.Typeface","public class Typeface{public static final Typeface SANS_SERIF=new "
         +"Typeface();public static final Typeface MONOSPACE=new Typeface();public static Typeface "
         +"create(Typeface f,int w,boolean i){return f;}}"},
        {"graphics.drawable.Drawable","public class Drawable{public Integer tint;public Drawable "
         +"mutate(){return this;}public void setTint(int c){tint=Integer.valueOf(c);}public void "
         +"setTintList(ColorStateList l){if(l==null) tint=null;}}"},
        {"hardware.display.DisplayManager","public class DisplayManager{public interface DisplayLis"
         +"tener{void onDisplayAdded(int id);void onDisplayRemoved(int id);void onDisplayChanged(in"
         +"t id);}public void registerDisplayListener(DisplayListener l,Handler h){}public void "
         +"unregisterDisplayListener(DisplayListener l){}}"},
        {"text.Spanned","public interface Spanned extends CharSequence{int SPAN_EXCLUSIVE_EXCLUSIVE"
         +"=33;}"},
        {"text.Spannable","public interface Spannable extends Spanned{void setSpan(Object w,int "
         +"s,int e,int f);void removeSpan(Object w);}"},
        {"text.Editable","public interface Editable extends Spannable{}"},
        {"text.TextUtils","public class TextUtils{public static boolean equals(CharSequence "
         +"a,CharSequence b){return a==b||(a!=null&&b!=null&&a.toString().equals(b.toString()));}"
         +"}"},
        {"text.style.ForegroundColorSpan","public class ForegroundColorSpan{public ForegroundColorS"
         +"pan(int c){}}"},
        {"text.style.TypefaceSpan","public class TypefaceSpan{public TypefaceSpan(Typeface t){}}"},
        {"view.ActionMode","public class ActionMode{public boolean finished;public void finish(){fi"
         +"nished=true;}public interface Callback{boolean onCreateActionMode(ActionMode m,Menu "
         +"menu);boolean onPrepareActionMode(ActionMode m,Menu menu);boolean onActionItemClicked(Ac"
         +"tionMode m,MenuItem item);void onDestroyActionMode(ActionMode m);}}"},
        {"view.Choreographer","public class Choreographer{static final Choreographer INST=new "
         +"Choreographer();public interface FrameCallback{void doFrame(long ns);}public static "
         +"Choreographer getInstance(){return INST;}public void postFrameCallback(FrameCallback "
         +"c){}public void removeFrameCallback(FrameCallback c){}}"},
        {"view.KeyEvent","public class KeyEvent{public static final int ACTION_DOWN=0,ACTION_UP=1;"
         +"public static final int KEYCODE_BACK=4,KEYCODE_A=29,KEYCODE_B=30;public static final "
         +"int KEYCODE_C=31,KEYCODE_TAB=61,KEYCODE_ENTER=66;final int action,code;public "
         +"KeyEvent(int a,int c){action=a;code=c;}public KeyEvent(KeyEvent o){action=o.action;"
         +"code=o.code;}public int getAction(){return action;}public int getKeyCode(){return code;}"
         +"public int getRepeatCount(){return 0;}public long getEventTime(){return 1000L;}public "
         +"boolean isCanceled(){return false;}public boolean isShiftPressed(){return false;}public "
         +"boolean isCtrlPressed(){return false;}public boolean isAltPressed(){return false;}"
         +"public boolean isMetaPressed(){return false;}public boolean isPrintingKey(){return "
         +"code>=29&&code<=54;}}"},
        {"view.SurfaceHolder","public interface SurfaceHolder{interface Callback{void surfaceCreate"
         +"d(SurfaceHolder h);void surfaceChanged(SurfaceHolder h,int f,int w,int ht);void "
         +"surfaceDestroyed(SurfaceHolder h);}void addCallback(Callback c);void setFormat(int f);"
         +"Surface getSurface();}"},
        {"view.ViewConfiguration","public class ViewConfiguration{static final ViewConfiguration "
         +"INST=new ViewConfiguration();public static ViewConfiguration get(Context c){return INST;"
         +"}public int getScaledTouchSlop(){return 8;}public int getScaledMinimumFlingVelocity(){re"
         +"turn 50;}public int getScaledMaximumFlingVelocity(){return 8000;}public static int "
         +"getTapTimeout(){return 100;}public static int getDoubleTapTimeout(){return 300;}public "
         +"static int getLongPressTimeout(){return 400;}}"},
        {"view.ViewTreeObserver","public class ViewTreeObserver{public interface OnPreDrawListener{"
         +"boolean onPreDraw();}public final List<Runnable> commits=new ArrayList<>();public "
         +"boolean isAlive(){return true;}public void addOnPreDrawListener(OnPreDrawListener l){}"
         +"public void removeOnPreDrawListener(OnPreDrawListener l){}public void registerFrameCommi"
         +"tCallback(Runnable r){commits.add(r);}public boolean unregisterFrameCommitCallback(Runna"
         +"ble r){return commits.remove(r);}}"},
        {"view.View","public class View{public static final int VISIBLE=0,GONE=8;public static "
         +"final int IMPORTANT_FOR_ACCESSIBILITY_YES=1;public static final int IMPORTANT_FOR_ACCESS"
         +"IBILITY_NO=2;final Context ctx;int vis=VISIBLE;boolean focused;boolean attached;float "
         +"x,y,alpha=1f;Rect clip;ViewGroup.LayoutParams lp;final ViewTreeObserver vto=new "
         +"ViewTreeObserver();public int paddingTop,requestFocusCount;public final List<Runnable> "
         +"posted=new ArrayList<>();public View(Context c){ctx=c;}public Context getContext(){retur"
         +"n ctx;}public Resources getResources(){return ctx.getResources();}public Display "
         +"getDisplay(){return null;}public View getRootView(){return this;}public View "
         +"findFocus(){return focused?this:null;}public IBinder getWindowToken(){return null;}"
         +"public WindowInsets getRootWindowInsets(){return null;}public ViewTreeObserver "
         +"getViewTreeObserver(){return vto;}public boolean isAttachedToWindow(){return attached;}"
         +"protected void onAttachedToWindow(){attached=true;}protected void onDetachedFromWindow()"
         +"{attached=false;}public void onVisibilityAggregated(boolean s){}public void "
         +"onWindowFocusChanged(boolean f){}public void setVisibility(int v){vis=v;}public int "
         +"getVisibility(){return vis;}public boolean hasFocus(){return focused;}public boolean "
         +"isFocused(){return focused;}public boolean requestFocus(){focused=true;requestFocusCount"
         +"++;return true;}public void clearFocus(){focused=false;}public void setAlpha(float "
         +"a){alpha=a;}public float getAlpha(){return alpha;}public void setX(float v){x=v;}public "
         +"float getX(){return x;}public void setY(float v){y=v;}public float getY(){return y;}"
         +"public int getWidth(){return lp!=null?lp.width:0;}public int getHeight(){return "
         +"lp!=null?lp.height:0;}public int getScrollX(){return 0;}public int getScrollY(){return "
         +"0;}public void scrollTo(int a,int b){}public void setClipBounds(Rect r){clip=r;}public "
         +"Rect getClipBounds(){return clip;}public ViewGroup.LayoutParams getLayoutParams(){return"
         +" lp;}public void setLayoutParams(ViewGroup.LayoutParams p){lp=p;}public void "
         +"setBackground(Drawable d){}public void setPadding(int l,int t,int r,int b){paddingTop=t;"
         +"}public void setImportantForAccessibility(int m){}public void setFocusableInTouchMode(bo"
         +"olean b){}public void setDefaultFocusHighlightEnabled(boolean b){}public void "
         +"setSaveEnabled(boolean b){}public void invalidate(){}public void postInvalidateOnAnimati"
         +"on(){}public void requestLayout(){}public boolean isLayoutRequested(){return false;}"
         +"public void requestApplyInsets(){}public int getSystemUiVisibility(){return 0;}public "
         +"void setSystemUiVisibility(int v){}public boolean post(Runnable r){posted.add(r);return "
         +"true;}public boolean postDelayed(Runnable r,long d){posted.add(r);return true;}public "
         +"void postOnAnimation(Runnable r){posted.add(r);}public boolean removeCallbacks(Runnable "
         +"r){return posted.remove(r);}public boolean dispatchKeyEvent(KeyEvent e){return false;}"
         +"public boolean dispatchKeyEventPreIme(KeyEvent e){return false;}public boolean "
         +"onKeyDown(int c,KeyEvent e){return false;}}"},
        {"view.ViewGroup","import java.util.function.Consumer;public class ViewGroup extends "
         +"View{public static Consumer<KeyEvent> keyHook;public static class LayoutParams{public "
         +"static final int MATCH_PARENT=-1;public int width,height;public LayoutParams(int w,int "
         +"h){width=w;height=h;}}public ViewGroup(Context c){super(c);}public void addView(View "
         +"v,int w,int h){v.setLayoutParams(new android.widget.FrameLayout.LayoutParams(w,h));}"
         +"@Override public boolean dispatchKeyEvent(KeyEvent e){if(keyHook!=null) keyHook.accept(e"
         +");return true;}}"},
        {"view.SurfaceView","public class SurfaceView extends View{final SurfaceHolder h=new "
         +"SurfaceHolder(){public void addCallback(Callback c){}public void setFormat(int f){}"
         +"public Surface getSurface(){return null;}};public SurfaceView(Context c){super(c);}"
         +"public SurfaceHolder getHolder(){return h;}public void setZOrderMediaOverlay(boolean "
         +"b){}}"},
        {"view.accessibility.AccessibilityManager","public class AccessibilityManager{public "
         +"interface AccessibilityStateChangeListener{void onAccessibilityStateChanged(boolean b);}"
         +"public boolean addAccessibilityStateChangeListener(AccessibilityStateChangeListener "
         +"l){return true;}public boolean removeAccessibilityStateChangeListener(AccessibilityState"
         +"ChangeListener l){return true;}public boolean isEnabled(){return false;}public boolean "
         +"isTouchExplorationEnabled(){return false;}}"},
        {"view.accessibility.AccessibilityNodeProvider","public class AccessibilityNodeProvider{}"},
        {"view.inputmethod.BaseInputConnection","public class BaseInputConnection{public static "
         +"void removeComposingSpans(Spannable s){}public static int getComposingSpanStart(Spannabl"
         +"e s){return -1;}}"},
        {"view.inputmethod.InputMethodManager","public class InputMethodManager{public int showCall"
         +"s,hideCalls,restartCalls;public boolean showSoftInput(View v,int f){showCalls++;return "
         +"true;}public boolean hideSoftInputFromWindow(IBinder t,int f){hideCalls++;return true;}"
         +"public void restartInput(View v){restartCalls++;}}"},
        {"widget.FrameLayout","public class FrameLayout extends ViewGroup{public static class "
         +"LayoutParams extends ViewGroup.LayoutParams{public LayoutParams(int w,int h){super(w,h);"
         +"}}public FrameLayout(Context c){super(c);}}"},
        {"widget.OverScroller","public class OverScroller{public OverScroller(Context c){}public "
         +"boolean isFinished(){return true;}public void abortAnimation(){}}"},
        {"widget.TextView","public class TextView extends View{public interface OnEditorActionListe"
         +"ner{boolean onEditorAction(TextView v,int code,KeyEvent e);}protected static final "
         +"class Buf implements Editable{final String s;final List<Object> spans=new ArrayList<>();"
         +"Buf(String s){this.s=s;}public int length(){return s.length();}public char charAt(int "
         +"i){return s.charAt(i);}public CharSequence subSequence(int a,int b){return s.subSequence"
         +"(a,b);}public String toString(){return s;}public void setSpan(Object w,int a,int b,int "
         +"f){spans.add(w);}public void removeSpan(Object w){spans.remove(w);}}protected Buf "
         +"buf=new Buf(\"\");CharSequence hint;protected int selStart,selEnd;int textColor,hintColo"
         +"r;int highlight=0x440000ff;Typeface tf;Drawable cursor=new Drawable();public "
         +"TextView(Context c){super(c);}public CharSequence getText(){return buf;}public void "
         +"setText(CharSequence t){int before=buf.length();String s=t==null?\"\":t.toString();"
         +"buf=new Buf(s);selStart=0;selEnd=0;onTextChanged(buf,0,before,s.length());onSelectionCha"
         +"nged(0,0);}public CharSequence getHint(){return hint;}public void setHint(CharSequence "
         +"h){hint=h;}public int getSelectionStart(){return selStart;}public int getSelectionEnd(){"
         +"return selEnd;}public boolean hasSelection(){return selStart!=selEnd;}public Layout "
         +"getLayout(){return null;}public void setMinWidth(int v){}public void setMinHeight(int "
         +"v){}public void setIncludeFontPadding(boolean b){}public void setOnEditorActionListener("
         +"OnEditorActionListener l){}public void setCustomSelectionActionModeCallback(ActionMode.C"
         +"allback c){}public void setCustomInsertionActionModeCallback(ActionMode.Callback c){}"
         +"public void setSingleLine(boolean b){}public void setInputType(int t){}public void "
         +"setImeOptions(int o){}public void setGravity(int g){}public void setTypeface(Typeface "
         +"t){tf=t;}public Typeface getTypeface(){return tf;}public void setTextSize(int u,float "
         +"s){}public void setLineHeight(int h){}public void setTextColor(int c){textColor=c;}"
         +"public int getCurrentTextColor(){return textColor;}public void setHintTextColor(int "
         +"c){hintColor=c;}public int getCurrentHintTextColor(){return hintColor;}public void "
         +"setCursorVisible(boolean b){}public int getHighlightColor(){return highlight;}public "
         +"void setHighlightColor(int c){highlight=c;}public Drawable getTextCursorDrawable(){retur"
         +"n cursor;}public void setTextCursorDrawable(Drawable d){cursor=d;}public Drawable "
         +"getTextSelectHandle(){return null;}public void setTextSelectHandle(Drawable d){}public "
         +"Drawable getTextSelectHandleLeft(){return null;}public void setTextSelectHandleLeft(Draw"
         +"able d){}public Drawable getTextSelectHandleRight(){return null;}public void "
         +"setTextSelectHandleRight(Drawable d){}protected void onTextChanged(CharSequence t,int "
         +"s,int b,int c){}protected void onSelectionChanged(int s,int e){}}"},
        {"widget.EditText","public class EditText extends TextView{public EditText(Context "
         +"c){super(c);}@Override public Editable getText(){return buf;}public void setSelection(in"
         +"t a,int b){selStart=a;selEnd=b;onSelectionChanged(a,b);}}"},
    };

    private static List<String> writeStubs(Path root) throws IOException {
        List<String> paths = new ArrayList<>(STUBS.length);
        for (String[] e : STUBS) {
            String fqn = "android." + e[0], pkg = fqn.substring(0, fqn.lastIndexOf('.'));
            Path p = root.resolve(fqn.replace('.', '/') + ".java");
            Files.createDirectories(p.getParent());
            String src = "package " + pkg + ";" + STUB_IMPORTS + e[1];
            Files.write(p, src.getBytes(StandardCharsets.UTF_8));
            paths.add(p.toString());
        }
        return paths;
    }
}
