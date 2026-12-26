const DIET_LABELS = {
  veg: 'vegetarian',
  eggetarian: 'eggetarian',
  jain: 'Jain',
  nonveg: 'non-vegetarian',
}

export function getCartErrorMessage(error, fallback = 'Unable to update your cart. Please try again.') {
  const status = error?.response?.status
  if (!error?.response || status >= 500) return fallback

  const detail = error.response.data?.detail
  if (typeof detail !== 'string') return fallback

  const dietaryMismatch = detail.match(
    /Dish '([^']+)' is not compatible with your saved (\w+) preference/i,
  )
  if (dietaryMismatch) {
    const preference = DIET_LABELS[dietaryMismatch[2].toLowerCase()] || 'dietary'
    return `${dietaryMismatch[1]} doesn't match your saved ${preference} preference. Choose another dish or update your dietary preference in Profile.`
  }

  const normalized = detail.toLowerCase()
  if (normalized.includes('allergen')) {
    return 'This dish cannot be added because its allergen information conflicts with, or is insufficient for, your saved restrictions. Choose another dish.'
  }
  if (normalized.includes('cart item not found')) {
    return 'That item is no longer in your cart. Refresh the cart and try again.'
  }
  if (normalized.includes('restaurant') && normalized.includes('closed')) {
    return 'This restaurant is closed and cannot accept cart items right now.'
  }
  if (normalized.includes('dish') && normalized.includes('unavailable')) {
    return 'This dish is currently unavailable. Please choose another item.'
  }

  return detail
}
