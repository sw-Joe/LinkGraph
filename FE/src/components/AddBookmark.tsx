import React, { useState } from "react";
import { bookmarkService } from "../utils/bookmarkService";

export const AddBookmark: React.FC<{ onAdded: () => void }> = ({ onAdded }) => {
    const [url, setUrl] = useState("");
    const [msg, setMsg] = useState("");

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!url.trim()) return;
        try {
            const r = await bookmarkService.createBookmark({ url: url.trim() });
            setMsg(
                r.status === "isolated"
                    ? `격리됨: ${r.bookmark.isolationReason}`
                    : "등록 완료 (임베딩 처리 중)",
            );
            setUrl("");
            onAdded();
        } catch (err: any) {
            setMsg(err.message);
        }
    };

    return (
        <form onSubmit={submit} className="search-form-wrapper">
            <input
                className="search-input-field"
                placeholder="URL을 입력해 북마크 등록..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
            />
            {msg && <div className="text-xs text-slate-400 py-1">{msg}</div>}
        </form>
    );
};
