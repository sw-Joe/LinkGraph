// apps/FE/src/components/SideBar.tsx
import React from "react";
import { AddBookmark } from "./AddBookmark";
import { Search } from "./Search";
import "./Search.css";

interface SideBarProps {
    onAdded: () => void;
    onSearchComplete: (matchingIds: string[]) => void;
    onSearchClear: () => void;
}

export const SideBar: React.FC<SideBarProps> = ({
    onAdded,
    onSearchComplete,
    onSearchClear,
}) => {
    return (
        <aside className="ikg-sidebar-container">
            <div className="sidebar-header-zone">
                <h2 className="sidebar-title">LinkGraph: 북마크 탐색기</h2>
                <p className="sidebar-subtitle">
                    Hybrid Search(Keyword, Vecter) Core
                </p>
            </div>
            <div className="sidebar-content-scroll-zone">
                <AddBookmark onAdded={onAdded} />
                {/* 하이브리드 추론용 단일 입력창 컴포넌트 내장 바인딩 */}
                <Search
                    onSearchComplete={onSearchComplete}
                    onSearchClear={onSearchClear}
                />
            </div>
        </aside>
    );
};
