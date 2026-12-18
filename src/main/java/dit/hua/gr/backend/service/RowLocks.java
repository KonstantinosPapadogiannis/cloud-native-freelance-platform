package dit.hua.gr.backend.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.PersistenceContext;
import org.hibernate.Hibernate;
import org.springframework.stereotype.Component;

/** Row locks for decisions that read a state and then change it. */
@Component
public class RowLocks {

    @PersistenceContext
    private EntityManager entityManager;

    /**
     * Locks the entity's row until the transaction ends and reloads it, so the state read next is the committed one,
     * even when the entity was loaded earlier in the request.
     *
     * <p>The lock is taken by a query on the id, which waits for the row without comparing versions, and the entity
     * is refreshed afterwards. {@code lock()} would throw an optimistic-lock error when another transaction committed
     * first, and a single refresh that carries a lock mode throws a NullPointerException in Hibernate 7.4.
     */
    public void lock(Object entity) {
        Class<?> type = Hibernate.getClass(entity);
        Object id =
                entityManager.getEntityManagerFactory().getPersistenceUnitUtil().getIdentifier(entity);
        String name = entityManager.getMetamodel().entity(type).getName();
        entityManager
                .createQuery("select e.id from " + name + " e where e.id = :id", Object.class)
                .setParameter("id", id)
                .setLockMode(LockModeType.PESSIMISTIC_WRITE)
                .getResultList();
        entityManager.refresh(entity);
    }
}
