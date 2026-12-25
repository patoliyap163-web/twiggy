import { useEffect, useState } from 'react'

export function useAsync(loader, refreshKey) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const execute = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await loader()
      setData(response.data)
      return response.data
    } catch (requestError) {
      setError(
        requestError.response?.data?.detail ||
          requestError.message ||
          'Unable to load this content.',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    loader()
      .then((response) => {
        if (!active) return
        setData(response.data)
        setError('')
        setLoading(false)
      })
      .catch((requestError) => {
        if (!active) return
        setError(
          requestError.response?.data?.detail ||
            requestError.message ||
            'Unable to load this content.',
        )
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refreshKey, loader])

  return { data, loading, error, execute }
}
