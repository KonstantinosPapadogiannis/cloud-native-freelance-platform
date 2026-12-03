package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Instant;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.TaskScheduler;

/** A job stuck on a slow mail server must not hold back the others, such as the chat heartbeat. */
class SchedulingPoolIT extends ApiTestBase {

    @Autowired
    @Qualifier("taskScheduler")
    TaskScheduler scheduler;

    @Test
    void aBlockedJobLeavesRoomForAnother() throws Exception {
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch ran = new CountDownLatch(1);
        try {
            scheduler.schedule(
                    () -> {
                        try {
                            release.await(10, TimeUnit.SECONDS);
                        } catch (InterruptedException e) {
                            Thread.currentThread().interrupt();
                        }
                    },
                    Instant.now());
            scheduler.schedule(ran::countDown, Instant.now());

            assertThat(ran.await(3, TimeUnit.SECONDS)).isTrue();
        } finally {
            release.countDown();
        }
    }
}
