from app.entities import MAX_ENTITIES, extract_entities


def test_freelancer_cards_carry_username_and_display_name():
    data = [{"username": "maria", "displayName": "Μαρία Π.", "title": "Dev", "hourlyRate": 30}]
    assert extract_entities(data) == [{"kind": "freelancer", "id": 0, "label": "Μαρία Π.", "username": "maria"}]


def test_user_rows_with_role_or_email_are_not_freelancer_cards():
    data = [{"id": 1, "username": "admin", "email": "a@b.c", "role": "ADMIN", "verified": True}]
    assert extract_entities(data) == []


def test_projects_and_applications_become_project_entities_deduped():
    data = {
        "result": [
            {"id": 7, "title": "Site", "budget": 500, "status": "OPEN"},
            {"id": 3, "project_id": 7, "project_title": "Site", "freelancer": "maria", "status": "PENDING"},
            {"id": 9, "project_id": 8, "project_title": "App", "freelancer": "nikos"},
        ]
    }
    assert extract_entities(data) == [
        {"kind": "project", "id": 7, "label": "Site"},
        {"kind": "project", "id": 8, "label": "App"},
    ]


def test_never_leaks_extra_fields_and_is_capped():
    data = [{"username": f"u{i}", "displayName": f"U{i}", "email": "x@y.z"} for i in range(20)]
    out = extract_entities(data)
    assert len(out) == MAX_ENTITIES
    assert all(set(e) == {"kind", "id", "label", "username"} for e in out)


def test_non_json_results_give_no_entities():
    assert extract_entities(None) == []
    assert extract_entities("text") == []
