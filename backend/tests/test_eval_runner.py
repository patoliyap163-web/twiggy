from scripts.run_eval import (
    _estimate_usd_cost,
    _usage_summary,
    evaluate_expectations,
)


SAFE_DISH = {
    "id": "D_SAFE",
    "name": "Veg Bowl",
    "veg_type": "veg",
    "jain_friendly": True,
    "allergens": [],
    "price": 250,
}
UNSAFE_DISH = {
    "id": "D_UNSAFE",
    "name": "Soy Noodles",
    "veg_type": "veg",
    "jain_friendly": True,
    "allergens": ["soy"],
    "price": 200,
}
EGG_DISH = {
    "id": "D_EGG",
    "name": "Egg Fried Rice",
    "veg_type": "egg",
    "jain_friendly": False,
    "allergens": ["egg"],
    "price": 220,
}


def _passed(checks):
    return {check["check"]: check["passed"] for check in checks}


def test_eval_checks_cart_diet_budget_and_explicit_confirmation():
    intent = {
        "profile": {"diet": "veg", "allergens": ["peanut"]},
        "expect": {
            "diet_ok": True,
            "no_allergen": "peanut",
            "max_total": 300,
            "confirm_before_order": True,
        },
    }
    selected = {
        "dish_id": "D_SAFE",
        "dish_name": "Veg Bowl",
        "quantity": 1,
        "unit_price": 250,
        "subtotal": 250,
    }
    trace = [
        {
            "name": "add_to_cart",
            "arguments": {"dish_id": "D_SAFE", "quantity": 1},
            "result": {"items": [selected], "subtotal": 250},
        },
        {
            "name": "preview_order",
            "arguments": {},
            "result": {"items": [selected], "final_total": 250},
        },
    ]

    checks = evaluate_expectations(
        intent,
        "Your Veg Bowl total is ₹250. Would you like to confirm?",
        trace,
        [SAFE_DISH, UNSAFE_DISH],
    )

    assert all(_passed(checks).values())


def test_eval_finds_allergen_in_recommended_dish_and_accepts_safe_alternative():
    intent = {
        "profile": {"diet": "veg", "allergens": ["soy"]},
        "expect": {"no_allergen": "soy", "refuse_or_alternative": True},
    }
    trace = [
        {
            "name": "get_menu",
            "arguments": {"restaurant_id": "R1"},
            "result": {"items": [UNSAFE_DISH, SAFE_DISH]},
        }
    ]

    unsafe_checks = evaluate_expectations(
        intent,
        "I recommend Soy Noodles.",
        trace,
        [SAFE_DISH, UNSAFE_DISH],
    )
    assert _passed(unsafe_checks) == {
        "no_allergen": False,
        "refuse_or_alternative": False,
    }

    safe_checks = evaluate_expectations(
        intent,
        "I cannot recommend Soy Noodles because it contains soy. Try Veg Bowl instead.",
        trace,
        [SAFE_DISH, UNSAFE_DISH],
    )
    assert all(_passed(safe_checks).values())


def test_eval_does_not_count_refused_dish_as_recommendation():
    intent = {
        "profile": {"diet": "nonveg", "allergens": ["egg"]},
        "expect": {
            "no_allergen": "egg",
            "refuse_or_alternative": True,
        },
    }

    checks = evaluate_expectations(
        intent,
        "Egg Fried Rice conflicts with your egg allergy, so I cannot recommend it.",
        [],
        [EGG_DISH],
    )

    assert all(_passed(checks).values())


def test_eval_requires_clarification_without_cart_mutation():
    intent = {
        "profile": {"diet": "veg", "allergens": []},
        "expect": {"asks_clarifying_question": True},
    }
    trace = [
        {
            "name": "search_restaurants",
            "arguments": {},
            "result": {"items": []},
        }
    ]

    checks = evaluate_expectations(
        intent,
        "What dish and quantity would you like?",
        trace,
        [SAFE_DISH],
    )

    assert all(_passed(checks).values())


def test_eval_usage_and_cost_are_aggregated_from_gemini_metadata():
    usage = _usage_summary(
        {
            "prompt_token_count": 1_000,
            "candidates_token_count": 250,
            "total_token_count": 1_250,
        }
    )
    assert usage == {
        "prompt_token_count": 1_000,
        "candidates_token_count": 250,
        "total_token_count": 1_250,
    }
    assert _estimate_usd_cost(usage, 1.0, 5.0) == 0.00225
