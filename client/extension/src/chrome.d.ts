declare namespace chrome {
  namespace runtime {
    interface LastError {
      message?: string
    }

    const lastError: LastError | undefined

    const onMessage: {
      addListener(
        callback: (
          message: ExtensionMessage,
          sender: unknown,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void
    }

    function sendMessage(
      message: ExtensionMessage,
      callback: (response: unknown) => void,
    ): void
  }

  namespace tabs {
    interface Tab {
      id?: number
      url?: string
    }

    function query(
      queryInfo: { active: boolean; currentWindow: boolean },
      callback: (tabs: Tab[]) => void,
    ): void

    function sendMessage(
      tabId: number,
      message: ExtensionMessage,
      callback: (response: unknown) => void,
    ): void

    function create(
      createProperties: { url: string },
      callback: () => void,
    ): void
  }

  namespace scripting {
    function executeScript(
      injection: { target: { tabId: number }; files: string[] },
    ): Promise<unknown[]>
  }
}
