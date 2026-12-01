package dit.hua.gr.backend.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.springframework.stereotype.Component;

/** Row locks for decisions that read a state and then change it. */
@Component
public class RowLocks {

    @PersistenceContext
    private EntityManager entityManager;

    /**
     * Locks the entity's row until the transaction ends and reloads it, so the state read next is the committed one,
     * even when the entity was loaded earlier in the request.
     */
    public void lock(Object entity) {
        entityManager.refresh(entity, LockModeType.PESSIMISTIC_WRITE);
    }
}
