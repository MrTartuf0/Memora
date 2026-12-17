import { reactive } from 'vue'

const toast = reactive({ message: '', key: 0 })
let timer: ReturnType<typeof setTimeout> | undefined

export function useToast() {
  return {
    toast,
    show(message: string, ms = 2800) {
      toast.message = message
      toast.key++
      clearTimeout(timer)
      timer = setTimeout(() => { toast.message = '' }, ms)
    },
  }
}
